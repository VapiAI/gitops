// Strict pass/fail verdict for a simulation run.
//
// Pure (no I/O, no config.ts) so `npm run sim` and the PR check share it and
// tests can pin every case. The API shapes it reads:
//   - GET /eval/simulation/run/:id → a run with `status` (queued | running |
//     ended) and `itemCounts` (total, passed, failed, running, queued,
//     canceled). There is no `results` field on the run.
//   - GET /eval/simulation/run/:id/item → items with `status` (queued |
//     running | evaluating | passed | failed | canceled) and, once
//     evaluated, `results.evaluations[]` — or, for a transcript replay,
//     `results.transcriptEvaluation` (word error rate and key values)
//     with `results.evaluations` empty. Latency budgets are in
//     `results.latencyEvaluations`.
//
// A run only passes when every expected item exists, passed, and had at
// least one required evaluation that was actually scored: a judge, a replay
// metric or key value, or a latency budget. "All evaluations skipped" is not
// a pass (see docs/learnings/simulations.md).

export interface SimRunItemCounts {
  total: number;
  passed: number;
  failed: number;
  running: number;
  queued: number;
  canceled: number;
}

export interface SimRun {
  id: string;
  status?: string;
  itemCounts?: SimRunItemCounts;
}

export interface SimRunEvaluation {
  name?: string;
  comparator?: string;
  expectedValue?: unknown;
  extractedValue?: unknown;
  passed?: boolean;
  required?: boolean;
  isSkipped?: boolean;
  skipReason?: string;
  error?: string;
}

// One transcript message. Tool calls arrive as `tool_calls` (with ids and
// function names) and their answers as `tool_call_result` (by call id).
export interface SimRunMessage {
  role?: string;
  message?: string;
  name?: string;
  toolCallId?: string;
  result?: unknown;
  toolCalls?: Array<{ id?: string; function?: { name?: string } }>;
}

export interface SimRunTranscriptMetric {
  metric?: string;
  comparator?: string;
  expectedValue?: number;
  // null when it couldn't be measured; the evaluation then fails.
  actualValue?: number | null;
  passed?: boolean;
  required?: boolean;
}

export interface SimRunTranscriptKeyValue {
  index?: number;
  // Absent for HIPAA, PCI and zero-data-retention orgs.
  value?: string;
  verdict?: string;
  required?: boolean;
}

export interface SimRunTranscriptEvaluation {
  passed?: boolean;
  wer?: number | null;
  evaluations?: SimRunTranscriptMetric[];
  keyValues?: SimRunTranscriptKeyValue[];
}

export interface SimRunLatencyEvaluation {
  metric?: string;
  aggregation?: string;
  thresholdMs?: number;
  // Absent when skipped or when no turn measured the metric.
  actualMs?: number;
  // false when skipped too: chat records no latency.
  passed?: boolean;
  required?: boolean;
  isSkipped?: boolean;
}

export interface SimRunItem {
  id: string;
  status?: string;
  // Why the item failed when no evaluation says, e.g. a replay whose
  // recording couldn't be fetched.
  failureReason?: string;
  results?: {
    passed?: boolean;
    evaluations?: SimRunEvaluation[];
    transcriptEvaluation?: SimRunTranscriptEvaluation;
    latencyEvaluations?: SimRunLatencyEvaluation[];
  };
  metadata?: {
    simulation?: { name?: string };
    scenario?: { name?: string };
    personality?: { name?: string };
    call?: { messages?: SimRunMessage[] };
  };
}

export type SimRunVerdictStatus = "passed" | "failed" | "incomplete";

export interface SimRunFailure {
  item: string;
  evaluation: string;
  comparator?: string;
  expected?: unknown;
  extracted?: unknown;
  reason?: string;
}

export interface SimRunVerdict {
  status: SimRunVerdictStatus;
  reason: string;
  failures: SimRunFailure[];
}

const TERMINAL_ITEM_STATUSES = new Set(["passed", "failed", "canceled"]);

export function simRunItemTerminal(item: SimRunItem): boolean {
  if (!TERMINAL_ITEM_STATUSES.has(item.status ?? "")) return false;
  // A passed/failed item without results is still being written.
  return item.status === "canceled" || item.results !== undefined;
}

// A labelled check gives every simulation in its run the same name (see
// runLabelBuild), so name those items by scenario and personality instead.
export function simRunItemLabels(items: SimRunItem[]): Map<string, string> {
  const names = new Set(items.map((item) => item.metadata?.simulation?.name));
  const shared = items.length > 1 && names.size === 1;
  return new Map(
    items.map((item) => {
      const simulation = item.metadata?.simulation?.name;
      const scenario = item.metadata?.scenario?.name;
      const personality = item.metadata?.personality?.name;
      if (!shared || !scenario) return [item.id, simulation ?? item.id];
      return [item.id, personality ? `${scenario} (${personality})` : scenario];
    }),
  );
}

function requiredScored(item: SimRunItem): boolean {
  const transcript = item.results?.transcriptEvaluation;
  const judges = (item.results?.evaluations ?? []).filter(
    (evaluation) => evaluation.required !== false,
  );
  const metrics = (transcript?.evaluations ?? []).filter(
    (metric) => metric.required !== false,
  );
  const keyValues = (transcript?.keyValues ?? []).filter(
    (keyValue) => keyValue.required === true,
  );
  if (judges.length > 0 || metrics.length > 0 || keyValues.length > 0)
    return (
      judges.some((evaluation) => evaluation.isSkipped !== true) ||
      metrics.some((metric) => typeof metric.actualValue === "number") ||
      keyValues.length > 0
    );
  // A latency budget says nothing about whether the conversation was right,
  // so it scores an item only when nothing else is required.
  return (item.results?.latencyEvaluations ?? []).some(
    (latency) =>
      latency.required !== false &&
      latency.isSkipped !== true &&
      typeof latency.actualMs === "number",
  );
}

// A replay's failures: required metrics that didn't hold and required key
// values that didn't come through exactly.
function transcriptFailures(item: SimRunItem, label: string): SimRunFailure[] {
  const transcript = item.results?.transcriptEvaluation;
  if (!transcript) return [];
  const metrics = (transcript.evaluations ?? [])
    .filter((metric) => metric.required !== false && metric.passed === false)
    .map((metric) => ({
      item: label,
      evaluation: metric.metric ?? "(unnamed metric)",
      comparator: metric.comparator,
      expected: metric.expectedValue,
      extracted: metric.actualValue,
    }));
  const keyValues = (transcript.keyValues ?? [])
    .filter(
      (keyValue) => keyValue.required === true && keyValue.verdict !== "exact",
    )
    .map((keyValue) => ({
      item: label,
      evaluation: `key value ${keyValue.value === undefined ? `#${keyValue.index}` : `"${keyValue.value}"`}`,
      expected: "exact",
      extracted: keyValue.verdict,
    }));
  return [...metrics, ...keyValues];
}

// Required latency expectations over their threshold, or never measured.
// Skipped ones (chat) don't count, as on the platform.
function latencyFailures(item: SimRunItem, label: string): SimRunFailure[] {
  return (item.results?.latencyEvaluations ?? [])
    .filter(
      (latency) =>
        latency.required !== false &&
        latency.isSkipped !== true &&
        latency.passed === false,
    )
    .map((latency) => ({
      item: label,
      evaluation:
        `latency ${latency.metric ?? "?"} ${latency.aggregation ?? ""}`.trim(),
      comparator: "<=",
      expected: latency.thresholdMs,
      extracted: latency.actualMs ?? "not measured",
    }));
}

function failuresList(items: SimRunItem[]): SimRunFailure[] {
  const failures: SimRunFailure[] = [];
  const labels = simRunItemLabels(items);
  for (const item of items) {
    if (item.status !== "failed") continue;
    const label = labels.get(item.id) ?? item.id;
    const failed = (item.results?.evaluations ?? []).filter(
      (evaluation) =>
        evaluation.required !== false &&
        (evaluation.passed === false || evaluation.error !== undefined),
    );
    const detail = [
      ...transcriptFailures(item, label),
      ...latencyFailures(item, label),
    ];
    // The platform's reason comes first, even beside evaluation detail: a
    // replay whose recording didn't download still reports a WER of null.
    const isBare = failed.length === 0 && detail.length === 0;
    if (isBare || item.failureReason)
      failures.push({
        item: label,
        evaluation: isBare ? "(no evaluation detail)" : "(failure reason)",
        ...(item.failureReason ? { reason: item.failureReason } : {}),
      });
    failures.push(...detail);
    for (const evaluation of failed) {
      failures.push({
        item: label,
        evaluation: evaluation.name ?? "(unnamed)",
        comparator: evaluation.comparator,
        expected: evaluation.expectedValue,
        extracted: evaluation.extractedValue,
        reason: evaluation.error ?? evaluation.skipReason,
      });
    }
  }
  return failures;
}

// `expected` is the number of items the run should have (simulations ×
// iterations). Pass `undefined` when it can't be known up front (a suite run
// by ID); the verdict then requires at least one item.
export function simRunVerdict(input: {
  run: SimRun;
  items: SimRunItem[];
  expected?: number;
}): SimRunVerdict {
  const { run, items, expected } = input;
  const failures = failuresList(items);
  const counts = run.itemCounts;

  if (counts && (counts.failed > 0 || failures.length > 0)) {
    return {
      status: "failed",
      reason: `${counts.failed} of ${counts.total} simulations failed`,
      failures,
    };
  }
  if (run.status !== "ended") {
    return {
      status: "incomplete",
      reason: `run did not end (status: ${run.status ?? "unknown"})`,
      failures,
    };
  }
  if (!counts) {
    return { status: "incomplete", reason: "run has no item counts", failures };
  }
  if (counts.total === 0) {
    return { status: "incomplete", reason: "run has no items", failures };
  }
  if (expected !== undefined && counts.total !== expected) {
    return {
      status: "incomplete",
      reason: `expected ${expected} items, run has ${counts.total}`,
      failures,
    };
  }
  if (counts.canceled > 0) {
    return {
      status: "incomplete",
      reason: `${counts.canceled} of ${counts.total} simulations were canceled`,
      failures,
    };
  }
  if (
    counts.queued > 0 ||
    counts.running > 0 ||
    counts.passed !== counts.total
  ) {
    return {
      status: "incomplete",
      reason: `only ${counts.passed} of ${counts.total} simulations finished`,
      failures,
    };
  }
  if (items.length !== counts.total) {
    return {
      status: "incomplete",
      reason: `fetched ${items.length} of ${counts.total} items`,
      failures,
    };
  }
  const notPassed = items.filter((item) => item.status !== "passed");
  if (notPassed.length > 0) {
    return {
      status: "incomplete",
      reason: `${notPassed.length} items are not marked passed`,
      failures,
    };
  }
  const unscored = items.filter((item) => !requiredScored(item));
  if (unscored.length > 0) {
    const labels = simRunItemLabels(items);
    return {
      status: "incomplete",
      reason: `${unscored.length} simulations had every required evaluation skipped (${unscored
        .map((item) => labels.get(item.id) ?? item.id)
        .join(", ")})`,
      failures,
    };
  }
  return {
    status: "passed",
    reason: `${counts.passed} of ${counts.total} simulations passed`,
    failures,
  };
}
