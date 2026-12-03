import "./engine-sandbox.ts";
import assert from "node:assert/strict";
import test from "node:test";
import {
  type SimRunItem,
  type SimRunItemCounts,
  simRunItemTerminal,
  simRunVerdict,
} from "../src/sim-result.ts";

// The verdict `npm run sim` and the PR check share. It must never report a
// pass unless every expected simulation ran, passed, and was actually
// scored — the old runner read a `results` field the API doesn't return and
// reported 0/0 as a pass.

function counts(overrides: Partial<SimRunItemCounts> = {}): SimRunItemCounts {
  return {
    total: 2,
    passed: 2,
    failed: 0,
    running: 0,
    queued: 0,
    canceled: 0,
    ...overrides,
  };
}

function item(
  id: string,
  status: string,
  evaluations: NonNullable<SimRunItem["results"]>["evaluations"] = [
    { name: "goal-met", required: true, passed: status === "passed" },
  ],
): SimRunItem {
  return {
    id,
    status,
    results: { passed: status === "passed", evaluations },
    metadata: { simulation: { name: `sim ${id}` } },
  };
}

const ended = (itemCounts?: SimRunItemCounts) => ({
  id: "run-1",
  status: "ended",
  itemCounts,
});

test("simRunVerdict: passes when every expected item passed and was scored", () => {
  const verdict = simRunVerdict({
    run: ended(counts()),
    items: [item("a", "passed"), item("b", "passed")],
    expected: 2,
  });
  assert.equal(verdict.status, "passed");
});

test("simRunVerdict: the old false-green shape (ended, no results) is not a pass", () => {
  // What GET /eval/simulation/run/:id actually returns: no `results` field.
  // With no items fetched, the run can't be called passed.
  const verdict = simRunVerdict({ run: ended(counts()), items: [] });
  assert.equal(verdict.status, "incomplete");
  assert.match(verdict.reason, /fetched 0 of 2 items/);
});

test("simRunVerdict: 0 items is incomplete, never a pass", () => {
  const verdict = simRunVerdict({
    run: ended(counts({ total: 0, passed: 0 })),
    items: [],
  });
  assert.equal(verdict.status, "incomplete");
});

test("simRunVerdict: a failed item fails the run and lists the failing judge", () => {
  const verdict = simRunVerdict({
    run: ended(counts({ passed: 1, failed: 1 })),
    items: [
      item("a", "passed"),
      item("b", "failed", [
        {
          name: "booking-confirmed",
          required: true,
          passed: false,
          comparator: "=",
          expectedValue: true,
          extractedValue: false,
        },
      ]),
    ],
  });
  assert.equal(verdict.status, "failed");
  assert.deepEqual(verdict.failures, [
    {
      item: "sim b",
      evaluation: "booking-confirmed",
      comparator: "=",
      expected: true,
      extracted: false,
      reason: undefined,
    },
  ]);
});

test("simRunVerdict: canceled items make the run incomplete", () => {
  const verdict = simRunVerdict({
    run: ended(counts({ passed: 1, canceled: 1 })),
    items: [item("a", "passed"), item("b", "canceled")],
  });
  assert.equal(verdict.status, "incomplete");
  assert.match(verdict.reason, /canceled/);
});

test("simRunVerdict: all required evaluations skipped is not a pass", () => {
  const skipped = [{ name: "audio-check", required: true, isSkipped: true }];
  const verdict = simRunVerdict({
    run: ended(counts()),
    items: [item("a", "passed"), item("b", "passed", skipped)],
  });
  assert.equal(verdict.status, "incomplete");
  assert.match(verdict.reason, /every required evaluation skipped/);
});

test("simRunVerdict: a skipped optional judge doesn't hide a scored required one", () => {
  const verdict = simRunVerdict({
    run: ended(counts({ total: 1, passed: 1 })),
    items: [
      item("a", "passed", [
        { name: "tone", required: false, isSkipped: true },
        { name: "goal-met", required: true, passed: true },
      ]),
    ],
  });
  assert.equal(verdict.status, "passed");
});

test("simRunVerdict: missing itemCounts is incomplete", () => {
  const verdict = simRunVerdict({
    run: ended(undefined),
    items: [item("a", "passed")],
  });
  assert.equal(verdict.status, "incomplete");
});

test("simRunVerdict: a count different from the expected one is incomplete", () => {
  const verdict = simRunVerdict({
    run: ended(counts()),
    items: [item("a", "passed"), item("b", "passed")],
    expected: 3,
  });
  assert.equal(verdict.status, "incomplete");
  assert.match(verdict.reason, /expected 3 items/);
});

test("simRunVerdict: a run that hasn't ended is incomplete", () => {
  const verdict = simRunVerdict({
    run: {
      id: "run-1",
      status: "running",
      itemCounts: counts({ passed: 1, running: 1 }),
    },
    items: [item("a", "passed")],
  });
  assert.equal(verdict.status, "incomplete");
});

test("simRunVerdict: a short item list is incomplete even when counts say passed", () => {
  const verdict = simRunVerdict({
    run: ended(counts()),
    items: [item("a", "passed")],
  });
  assert.equal(verdict.status, "incomplete");
});

test("simRunItemTerminal: passed or failed items need results; canceled doesn't", () => {
  assert.equal(simRunItemTerminal({ id: "a", status: "passed" }), false);
  assert.equal(simRunItemTerminal(item("a", "passed")), true);
  assert.equal(simRunItemTerminal({ id: "a", status: "canceled" }), true);
  assert.equal(simRunItemTerminal({ id: "a", status: "evaluating" }), false);
});

function replayItem(
  id: string,
  status: string,
  transcriptEvaluation: NonNullable<
    SimRunItem["results"]
  >["transcriptEvaluation"],
): SimRunItem {
  return {
    id,
    status,
    results: {
      passed: status === "passed",
      evaluations: [],
      transcriptEvaluation,
    },
    metadata: { simulation: { name: `sim ${id}` } },
  };
}

test("simRunVerdict: a passed transcript replay counts as scored, though it has no judges", () => {
  const verdict = simRunVerdict({
    run: ended(counts({ total: 1, passed: 1 })),
    items: [
      replayItem("a", "passed", {
        passed: true,
        evaluations: [
          {
            metric: "wer",
            comparator: "<=",
            expectedValue: 0.2,
            actualValue: 0.05,
            passed: true,
            required: true,
          },
        ],
        keyValues: [],
      }),
    ],
    expected: 1,
  });
  assert.equal(verdict.status, "passed");
});

test("simRunVerdict: a replay whose WER couldn't be measured and has no required key value is unscored", () => {
  const verdict = simRunVerdict({
    run: ended(counts({ total: 1, passed: 1 })),
    items: [
      replayItem("a", "passed", {
        passed: true,
        evaluations: [
          {
            metric: "wer",
            comparator: "<=",
            expectedValue: 0.2,
            actualValue: null,
            passed: true,
            required: true,
          },
        ],
        keyValues: [
          { index: 0, value: "lisinopril", verdict: "exact", required: false },
        ],
      }),
    ],
    expected: 1,
  });
  assert.equal(verdict.status, "incomplete");
});

test("simRunVerdict: a failed replay lists its failing metric and inexact required key values", () => {
  const verdict = simRunVerdict({
    run: ended(counts({ total: 1, passed: 0, failed: 1 })),
    items: [
      replayItem("a", "failed", {
        passed: false,
        evaluations: [
          {
            metric: "wer",
            comparator: "<=",
            expectedValue: 0.15,
            actualValue: 0.39,
            passed: false,
            required: true,
          },
        ],
        keyValues: [
          { index: 0, value: "lisinopril", verdict: "exact", required: true },
          { index: 1, value: "Delgado", verdict: "missed", required: true },
          { index: 2, verdict: "near", required: true },
          {
            index: 3,
            value: "Harbor Street",
            verdict: "missed",
            required: false,
          },
        ],
      }),
    ],
    expected: 1,
  });
  assert.deepEqual(verdict.failures, [
    {
      item: "sim a",
      evaluation: "wer",
      comparator: "<=",
      expected: 0.15,
      extracted: 0.39,
    },
    {
      item: "sim a",
      evaluation: 'key value "Delgado"',
      expected: "exact",
      extracted: "missed",
    },
    {
      item: "sim a",
      evaluation: "key value #2",
      expected: "exact",
      extracted: "near",
    },
  ]);
});

test("simRunVerdict: items sharing a run label are named by scenario and personality", () => {
  const labelled = (id: string, scenario: string): SimRunItem => ({
    ...item(id, "failed", [{ name: "judge", required: true, passed: false }]),
    metadata: {
      simulation: { name: "Background noise · PR #1" },
      scenario: { name: scenario },
      personality: { name: "Street caller" },
    },
  });
  const verdict = simRunVerdict({
    run: ended(counts({ passed: 0, failed: 2 })),
    items: [labelled("a", "Refill"), labelled("b", "Hours")],
    expected: 2,
  });
  assert.deepEqual(
    verdict.failures.map((f) => f.item),
    ["Refill (Street caller)", "Hours (Street caller)"],
  );
});

test("simRunVerdict: required latency expectations over budget or unmeasured are listed", () => {
  const latencyItem: SimRunItem = {
    id: "a",
    status: "failed",
    results: {
      passed: false,
      evaluations: [{ name: "judge", required: true, passed: true }],
      latencyEvaluations: [
        {
          metric: "turn",
          aggregation: "median",
          thresholdMs: 1500,
          actualMs: 1900,
          passed: false,
          required: true,
        },
        {
          metric: "model",
          aggregation: "p95",
          thresholdMs: 900,
          passed: false,
          required: true,
        },
        {
          metric: "voice",
          aggregation: "median",
          thresholdMs: 500,
          actualMs: 700,
          passed: false,
          required: false,
        },
        {
          metric: "transcriber",
          aggregation: "median",
          thresholdMs: 500,
          actualMs: 120,
          passed: true,
          required: true,
        },
      ],
    },
    metadata: { simulation: { name: "sim a" } },
  };
  const verdict = simRunVerdict({
    run: ended(counts({ total: 1, passed: 0, failed: 1 })),
    items: [latencyItem],
    expected: 1,
  });
  assert.deepEqual(verdict.failures, [
    {
      item: "sim a",
      evaluation: "latency turn median",
      comparator: "<=",
      expected: 1500,
      extracted: 1900,
    },
    {
      item: "sim a",
      evaluation: "latency model p95",
      comparator: "<=",
      expected: 900,
      extracted: "not measured",
    },
  ]);
});

test("simRunVerdict: a skipped latency expectation isn't listed as a failure", () => {
  // Over chat the platform writes skipped expectations as passed: false.
  const chatItem: SimRunItem = {
    id: "a",
    status: "failed",
    results: {
      passed: false,
      evaluations: [{ name: "goal-met", required: true, passed: false }],
      latencyEvaluations: [
        {
          metric: "turn",
          aggregation: "median",
          thresholdMs: 1500,
          passed: false,
          required: true,
          isSkipped: true,
        },
      ],
    },
    metadata: { simulation: { name: "sim a" } },
  };
  const verdict = simRunVerdict({
    run: ended(counts({ total: 1, passed: 0, failed: 1 })),
    items: [chatItem],
    expected: 1,
  });
  assert.deepEqual(
    verdict.failures.map((failure) => failure.evaluation),
    ["goal-met"],
  );
});

test("simRunVerdict: a measured required latency budget counts as scored", () => {
  const latencyOnly = (id: string, latency: object): SimRunItem => ({
    id,
    status: "passed",
    results: {
      passed: true,
      evaluations: [],
      latencyEvaluations: [
        {
          metric: "turn",
          aggregation: "median",
          thresholdMs: 1500,
          passed: true,
          required: true,
          ...latency,
        },
      ],
    },
    metadata: { simulation: { name: `sim ${id}` } },
  });
  const scored = simRunVerdict({
    run: ended(counts({ total: 1, passed: 1 })),
    items: [latencyOnly("a", { actualMs: 900 })],
    expected: 1,
  });
  assert.equal(scored.status, "passed");
  const skipped = simRunVerdict({
    run: ended(counts({ total: 1, passed: 1 })),
    items: [latencyOnly("a", { isSkipped: true })],
    expected: 1,
  });
  assert.equal(skipped.status, "incomplete");
});

test("simRunVerdict: a failed item with no evaluation detail gives its failureReason", () => {
  const failed: SimRunItem = {
    id: "a",
    status: "failed",
    failureReason: "The recordingUrl returned 403",
    results: { passed: false, evaluations: [] },
    metadata: { simulation: { name: "sim a" } },
  };
  const verdict = simRunVerdict({
    run: ended(counts({ total: 1, passed: 0, failed: 1 })),
    items: [failed],
    expected: 1,
  });
  assert.deepEqual(verdict.failures, [
    {
      item: "sim a",
      evaluation: "(no evaluation detail)",
      reason: "The recordingUrl returned 403",
    },
  ]);
});

test("simRunVerdict: a measured latency budget doesn't score an item whose required judges were all skipped", () => {
  const skippedJudge: SimRunItem = {
    id: "a",
    status: "passed",
    results: {
      passed: true,
      evaluations: [{ name: "goal-met", required: true, isSkipped: true }],
      latencyEvaluations: [
        {
          metric: "turn",
          aggregation: "median",
          thresholdMs: 1500,
          actualMs: 900,
          passed: true,
          required: true,
        },
      ],
    },
    metadata: { simulation: { name: "sim a" } },
  };
  const verdict = simRunVerdict({
    run: ended(counts({ total: 1, passed: 1 })),
    items: [skippedJudge],
    expected: 1,
  });
  assert.equal(verdict.status, "incomplete");
  assert.match(verdict.reason, /every required evaluation skipped/);
});

test("simRunVerdict: a failed item's failureReason comes first, beside its evaluation detail", () => {
  const failed: SimRunItem = {
    id: "a",
    status: "failed",
    failureReason: "The recordingUrl returned 403",
    results: {
      passed: false,
      evaluations: [],
      transcriptEvaluation: {
        passed: false,
        evaluations: [
          {
            metric: "wer",
            comparator: "<=",
            expectedValue: 0.1,
            actualValue: null,
            passed: false,
            required: true,
          },
        ],
      },
    },
    metadata: { simulation: { name: "sim a" } },
  };
  const verdict = simRunVerdict({
    run: ended(counts({ total: 1, passed: 0, failed: 1 })),
    items: [failed],
    expected: 1,
  });
  assert.deepEqual(verdict.failures, [
    {
      item: "sim a",
      evaluation: "(failure reason)",
      reason: "The recordingUrl returned 403",
    },
    {
      item: "sim a",
      evaluation: "wer",
      comparator: "<=",
      expected: 0.1,
      extracted: null,
    },
  ]);
});
