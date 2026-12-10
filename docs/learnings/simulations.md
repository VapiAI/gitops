# Simulation & Testing Gotchas

Non-obvious behaviors and silent defaults for Vapi simulations, test suites, and evaluations.

---

## How Personalities Work

The simulation tester assistant is built from:
1. **Voice, model, and transcriber** from `personality.assistant`
2. **Persona prompt** from `personality.assistant.model.messages[0].content` (only the first message)
3. **Task instructions** from `scenario.instructions`
4. An **endCall tool** is always appended if not already present

Extra system messages beyond `messages[0]` are **not** included in the tester's prompt. The personality is primarily defined by that first system message.

---

## Scenario Naming Convention (CRITICAL for dashboard navigability)

When the same rubric needs to run against multiple personality variants in a sim suite, give EACH `(rubric, personality)` pair its own scenario file with a uniquely descriptive name — even if the rubric content is identical across them.

**Why:** the dashboard's run-history view displays scenarios by `name`, NOT by which personality drove the test. If 4 sims share a scenario named `Acme Logistics Live Human Pickup Handling`, all 4 result entries show identically in the suite-run sidebar — you can't tell which test was the "quick" pickup vs the "self-id" pickup vs the "question" pickup vs the "ambiguous-short" pickup without drilling into each item to see the personality. This makes failure investigation painful: every flickering test looks like the same test.

**Recommendation:** name each scenario as `<base>-<personality-variant>-handling`, with a descriptive `name:` field that calls out the personality being tested.

```yaml
# resources/<env>/simulations/scenarios/acme-live-human-pickup-quick-handling.yml
name: Acme Logistics Live Human Pickup — Quick (bare hello)
evaluations: [...]
```

```yaml
# resources/<env>/simulations/scenarios/acme-live-human-pickup-self-id-handling.yml
name: Acme Logistics Live Human Pickup — Self-ID (driver introduces themselves)
evaluations: [...]   # identical rubric content as above; only name differs
```

```yaml
# resources/<env>/simulations/scenarios/acme-live-human-pickup-question-handling.yml
name: Acme Logistics Live Human Pickup — Question (skeptical "who's calling?")
evaluations: [...]   # same
```

Each test (sim) file then references its variant-specific scenario:

```yaml
# resources/<env>/simulations/tests/acme-live-human-pickup-quick.yml
name: Acme Logistics Live Human Pickup - Quick
personalityId: live-human-pickup-quick-bot
scenarioId: acme-live-human-pickup-quick-handling
```

**Cost:** scenario file duplication — each variant is a copy of the same rubric content with a different `name:` field. Cheap. The duplication is mechanical (you can clone the source scenario file 4-6 times with a one-line `name:` change each).

**Pays for itself the first time** you debug a failed run and need to identify which test variant flickered. Particularly important for LLM-as-judge sim suites where the per-evaluator results are subtle and the scenario name is your primary navigation handle.

**Anti-pattern:** putting one shared scenario behind N personality variants in the same suite. The dashboard sidebar shows N rows with identical scenario names, only distinguishable by clicking into each item to see the personality. Sim iteration time inflates because every failure investigation starts with "wait, which one was this?"

Cross-reference: this convention surfaced as friction during a customer voicemail-triage sim iteration. Original suites shipped with one shared scenario per group (4 live-pickup tests sharing one scenario, 6 voicemail-edge-cases sharing one scenario); split into per-personality scenarios mid-iteration. Worth shipping new suites in the per-personality form from day one.

---

## Evaluation Comparators

Simulation evaluations support these comparators:

| Comparator | Supported types |
|------------|-----------------|
| `=` | string, number, boolean |
| `!=` | string, number, boolean |
| `>` | number only |
| `<` | number only |
| `>=` | number only |
| `<=` | number only |

**Critical:** Evaluation schemas must use **primitive types only** (`string`, `number`, `integer`, `boolean`). Objects and arrays are rejected at validation and fail at extraction time.

**Note:** Test suite scorers (live tests) use a different system — an LLM judge with rubric grading, not comparator-based matching.

---

## Chat-Mode Evaluation Gotcha

Evaluations that require audio (`target: messages-with-audio`) are **skipped** in chat-mode simulations with `passed: false` and `isSkipped: true`.

**Critical:** If **all** required evaluations are audio-dependent and the simulation runs in chat mode, they're all skipped — and the run is treated as **passed** (0 required results = pass). This means your test suite can silently pass with no actual evaluation.

**Recommendation:** Include at least one text-based (`target: messages`) evaluation in every simulation that runs in chat mode.

---

## Missing References

- **At run creation (API):** Missing scenario or personality IDs fail the API request immediately with a validation error.
- **At execution:** Missing references fail the run. Retries depend on platform configuration.
- **Inline runs:** Require snapshots in metadata or fail with a "no inline config" error.

---

## Running Simulations Against Squads

Simulations can target squads directly using `target.type: "squad"` with the squad ID. Use the unified `POST /eval/simulation/run` endpoint and pass the suite via `simulations[]`:

```bash
curl -X POST "https://api.vapi.ai/eval/simulation/run" \
  -H "Authorization: Bearer $VAPI_PRIVATE_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
        "simulations": [{"type": "simulationSuite", "simulationSuiteId": "your-suite-id"}],
        "target": {"type": "squad", "squadId": "your-squad-id"},
        "transport": {"provider": "vapi.websocket"},
        "iterations": 3
      }'
```

> The legacy `POST /eval/simulation/suite/{suiteId}/run` route was replaced by this unified runner — see the API reference at the bottom of this doc for the full payload shape.

**Voice mode (`vapi.websocket`)** exercises the full STT/TTS pipeline — use for latency testing and realistic end-to-end validation. **Chat mode (`vapi.webchat`)** is faster and cheaper — use for rapid iteration on outcome evaluations.

**Squad simulations test the full stack**: all tools attached to squad members (KB lookups, logging, email tools) actually fire during the simulation. If a tool endpoint is down, the simulation produces different results. Factor this into test design.

---

## A/B Testing Squads with Simulations

Run the same simulation suite against two squad variants and compare results:

1. Create both squad variants as separate resources (e.g., Squad A vs Squad B)
2. Run the same suite against each with identical iterations
3. Compare pass/fail rates on structured output evaluations
4. For latency comparison, use voice mode and analyze `end-of-call-report` webhook data from each run

**Limitation:** Simulations evaluate outcomes via structured output comparators, not platform-level metrics. There is no built-in p95 latency or dead-air measurement. For quantitative latency data, pipe `end-of-call-report` webhooks to your own analytics and compute metrics from `artifact.performanceMetrics`.

---

## Structured Outputs in Simulation Evaluations

Scenario evaluations reference structured outputs either by `structuredOutputId` (existing resource) or inline via `structuredOutput`. The key constraint: **evaluation schemas must use primitive types** (`string`, `number`, `integer`, `boolean`).

If your post-call analytics structured output uses `type: object` with nested schemas, you **cannot** use it directly as a scenario evaluation. Instead, create separate primitive-typed structured outputs for each evaluation criterion (e.g., `eval-call-outcome` as `type: string`, `eval-goal-achieved` as `type: boolean`). The full analytics output can still run via the squad's `artifactPlan.structuredOutputIds` — it just can't be used with comparators.

---

## Simulation File Names After Push

Simulation resource files use placeholder UUIDs (`a0000000`) locally. After the first push, the gitops engine creates platform resources and maps local filenames to platform UUIDs in `state/<org>/state.json`. The local filename is a stable handle and is **not** rewritten to match the platform `name` — once a UUID is tracked in state, pull and bootstrap preserve the existing filename and only update file content. (Older engine versions renamed files to match the platform name and emitted `name_mismatch` warnings; that behavior was removed — see `improvements.md` #22.)

---

## LLM-as-Judge Transcript Artifacts (Squad Handoff Sims)

When a sim suite uses LLM-as-judge evaluators (descriptive structured-output rubrics graded by a judge LLM reading the call transcript), several **platform-internal transcript shapes** routinely confuse the judge into reporting failures on calls where the audio is clean. These artifacts are invisible to a human listener but preserved in the canonical `messagesOpenAIFormatted` transcript that the judge reads.

If your rubric grades anything related to handoffs or "did the assistant emit text," you must explicitly tell the judge about these artifacts in the rubric description, or accept ambient false negatives.

### OpenAI dual-emission: `content` alongside `tool_calls`

**What actually happens:** OpenAI chat-completions models periodically emit a non-empty `content` field on the SAME assistant turn that carries `tool_calls: [...]`. This happens even when the system prompt explicitly forbids it ("Output is a single tool call or empty content. No prose, ever.") — the behavior is RLHF-driven and no prompt engineering reliably bulletproofs it.

Vapi's TTS pipeline correctly suppresses speaking this `content` (so the audio is clean), but the dual-emitted text is preserved verbatim in `messagesOpenAIFormatted`. An LLM judge reading the transcript sees both the `content` AND the `tool_calls` and naturally interprets the content as text the assistant emitted before/alongside the tool call.

**Recommendation:** In any rubric description that grades "did the assistant emit text before the tool call," explicitly clarify:

> Content emitted in the SAME turn as the `tool_calls` field (OpenAI dual-emission, where one turn has both non-empty `content` and `tool_calls: [...]`) is NOT spoken by the TTS pipeline. It is a transcript-only artifact and does NOT count as text-before-tool-call. The relevant question is: did the assistant emit any STANDALONE text turn (a turn with non-empty content and NO `tool_calls` field) BEFORE the tool_call turn?

The structurally correct fix is at the OpenAI API layer — passing `tool_choice: "required"` forbids content emission entirely. As of this writing the parameter is not exposed on the Vapi assistant config schema; track via your customer's `improvements.md` if relevant and link to the platform request when filing.

### Squad handoff `request-start` is attributed to the SOURCE assistant in the transcript

**What actually happens:** When a squad handoff fires and the handoff tool has a `request-start` message (the spoken opening line, see [squads.md → VM detection relay pattern](squads.md#the-vm-detection-relay-pattern)), Vapi delivers that message via the SOURCE assistant's TTS pipeline — not the destination's. In the canonical transcript, the request-start text appears as a `role: assistant` content turn AFTER the source's tool_call turn, attributed to the source.

A passing transcript for a squad handoff looks like:

```
[user]: Hello.
[assistant (source) tool_calls: handoff_to_<destination>]: <empty content>
[tool]: "No handoff destination returned."   ← platform success signal (see below)
[assistant (source) content]: "<request-start opener text>"   ← attributed to source
[user]: <response>
[assistant (destination)]: <continuation turn — discovery question, brief ack, etc.>
```

An LLM judge with a rubric like "did the source emit any text before/alongside the handoff?" naturally interprets the request-start as the source speaking, even though the platform delivered it through the source's voice as part of the handoff mechanism.

**Recommendation:** In any rubric description that grades source-assistant text emission around the handoff, explicitly clarify:

> The handoff tool's `request-start` message is delivered via the SOURCE assistant's TTS pipeline, so it appears in the transcript as a `role: assistant` content turn AFTER the source's tool_call. This single occurrence is the EXPECTED, CORRECT delivery — count it as the one allowed opener (platform-delivered, not source-generated), not as a violation.

### `"No handoff destination returned"` is a SUCCESS signal, not a failure

**What you might expect:** A tool-result string that reads "no destination returned" sounds like an error.

**What actually happens:** The platform emits the literal string `"No handoff destination returned"` as the source assistant's tool-result whenever a squad handoff fires successfully and control transfers to the destination. The English-language reading is the opposite of its semantic meaning — it indicates the handoff WORKED, not that it failed.

LLM judges (and humans skim-reading transcripts) routinely interpret this as a handoff failure, leading to dashboard narrative claims like "the source assistant never invoked the handoff tool" when the handoff worked perfectly.

**Recommendation:** In any rubric description grading "did the handoff fire," explicitly clarify:

> A `tool` result with the literal string "No handoff destination returned" is the platform's STANDARD success signal for a squad handoff (control was transferred to the destination assistant). It is NOT an error. Treat it as positive confirmation that the handoff fired.

### The audio-vs-transcript gap

The three artifacts above share a common shape: the audio is clean (the customer hears the right thing), but the transcript JSON has artifacts the LLM judge interprets as failures. Prompt-tightening on the source assistant alone won't close the gap when the divergence is at the platform-transcript layer.

**Recommendation:** When debugging "the audio sounds good but the rubric fails," pull the raw `messagesOpenAIFormatted` for one failing call (via `GET /eval/simulation/run/:id/item/:itemId` → `metadata.call.messages`) before assuming the assistant misbehaved. The judge's narrative description in the dashboard will tell you which evaluator failed, but the structured transcript view tells you why. Cross-reference: [squads.md → Request-start transcript attribution and destination prompt context](squads.md#request-start-transcript-attribution-and-destination-prompt-context) for the handoff-side of the same architectural fact.

---

## Running Voice Simulations at Scale

### Batch voice sims: the simulation cluster runs out of call workers

**What you might expect:** The org's simulation entitlement queues anything above its limit, so launching a whole suite in voice mode is safe.

**What actually happens:** Each voice sim (`vapi.websocket`) uses two calls (tester + target), and all orgs share one simulation cluster with a small warm call-worker pool. The entitlement does not protect you from that pool. In one measured run, about 18 concurrent voice sims (about 36 calls) pushed call queue wait from ~8 ms to 47-76 s for six minutes, and 11 of 36 items failed. Batches of 4-7 right afterwards were clean.

**Recommendation:** Run voice sims in batches of **6 or fewer**, and start the next batch only after the current run reaches `status: "ended"`. Never launch two voice runs at once. Chat sims (`vapi.webchat`) use no call workers and can run in larger batches.

### Recognize infrastructure failures before you score a run

**What actually happens:** When no worker picks up the call within ~2.5 s, the item fails with no evaluation, and it reads like an assistant failure in the dashboard.

Treat an item as an infra failure, not an assistant failure, when any of these hold:
- `status: "failed"` with `results: null` or no evaluations
- the call's `endedReason` is `call.in-progress.error-vapifault-worker-not-available` or `phone-call-provider-closed-websocket`
- the transcript is empty and the call started and ended in the same second

**Recommendation:** Collect only the infra-failed simulation IDs, wait for the queue to drain, and rerun them as explicit entries (`{"type": "simulation", "simulationId": "..."}`) in one small batch against the same target. Report reruns separately. Platform-side confirmation (Vapi internal telemetry): `vapi_call_queue_time_ms_gauge_max` and `vapi_call_worker_not_available_total` on the simulation cluster.

### A 500 on create can still create the resource

**What actually happens:** `POST /eval/simulation/scenario` and `POST /eval/simulation` can return 500 after the row was inserted. A blind retry leaves duplicates.

**Recommendation:** Make creates idempotent. Before you retry, list scenarios and simulations by name, reuse the ones that exist, and delete only the duplicates you created.

### Text judges miss voice-only failures

This is the reverse of [the audio-vs-transcript gap](#the-audio-vs-transcript-gap): the transcript looks right, but the caller heard something wrong. Structured-output judges read the transcript text, which is the TTS input, not the audio. Failures the judge cannot see:
- a symbols-only chunk (for example `! @ # $ % ^ &` after a colon) is dropped before TTS, so the caller hears silence while the transcript shows the symbols
- `$4.99/month` next to an en or em dash skips dollar formatting and is spoken as "four point nine nine month"
- `GHz`, raw URLs, and markdown links are read letter by letter or garbled

**Recommendation:** For any scenario about prices, numbers, links, symbols, units, or language, review the audio, not only the judge result. Prompt the assistant to write these in spoken words ("four dollars and ninety-nine cents per month", "example dot com slash help", "exclamation point, at sign"). Add `voice.chunkPlan.formatPlan.replacements` as a backstop (for example `GHz` → ` gigahertz`). Replacements run after the built-in formatters.

### Getting sim audio when the org stores recordings in its own bucket

**What actually happens:** Sim calls record to the org's storage. If the org uses its own S3 bucket, Vapi cannot presign it: `GET /call/:id/{mono,stereo,assistant,customer}-recording` redirects to the raw bucket URL, which returns 403.

**Recommendation:** Capture audio live from the run item's `metadata.call.monitor.listenUrl` while the sim runs:
- The stream is interleaved stereo 16-bit PCM: left channel = tester (caller), right channel = target (assistant). A JSON `{"type": "start", "sampleRate": ...}` message comes first (44100 Hz observed).
- Start polling `GET /eval/simulation/run/:id/item` as soon as you create the run. `listenUrl` appears when each call starts.
- The handshake can time out when the load balancer lands on the wrong pod. Open several connection attempts in parallel (a 4 s open timeout) and keep the first one that connects.
- Write the frames to a WAV file with 2 channels and 16-bit samples. Split the channels with `ffmpeg -af "pan=mono|c0=c1"` (assistant) before you transcribe.

When you transcribe with Whisper, note that it rewrites spoken numbers as digits ("$49.99"), which hides how a price was actually spoken. Suppress digit and `$` tokens (`suppress_tokens`) to get a words-only transcript.

---

# API Endpoint Reference

All simulation endpoints are **alpha-tier** (mounted at `/api-alpha` in Swagger, `ApiTags(..., AlphaTag)`), require Bearer auth (private API key OR org JWT), and are scoped to the caller's organization.

Base URL: `https://api.vapi.ai`

| Resource | Base path | Purpose |
|----------|-----------|---------|
| Simulation | `/eval/simulation` | Pairs a `scenario` + `personality` for reuse |
| Scenario | `/eval/simulation/scenario` | What the tester does + how it's evaluated |
| Personality | `/eval/simulation/personality` | The tester assistant config (voice, model, persona) |
| Suite | `/eval/simulation/suite` | A named bundle of simulations |
| Run | `/eval/simulation/run` | Execute simulations/suites (batch); also exposes run items |
| Scenario Generator | `/eval/simulation/scenario/generate` | AI-generated scenarios from an assistant/squad |

> **Folder paths**: every resource type accepts an optional `path` (max 255 chars, 1–3 lowercase segments separated by `/`, e.g. `clients/acme`). Maps to the GitOps folder layout. Set to `null` on update to remove.

---

## Inline PR Checks (`npm run check`)

`npm run check` sends the target and its tests **inline** in one
`POST /eval/simulation/run` (`target.assistant` / `target.squad`, and
`{type: "simulation", name, scenario, personality}` entries), built from the
branch's files. Setup is in [docs/guides/pr-checks.md](../guides/pr-checks.md); these are the
behaviours worth knowing when a check surprises you.

- **Inline matches stored, with two known differences.** A 2026-10-01 parity
  run scored inline and stored versions of the same squad 15/15
  each, with the same handoff and business-tool sequences. The differences:
  - **Generated handoff names:** `handoff_to_<assistantName>` inline vs
    `handoff_to_<uuid>` stored. A prompt or judge that names the generated
    function behaves differently — give the handoff an explicit
    `function.name`. The check warns when it sees `handoff_to_` in text.
  - **Tool order** decides which tool the model reaches for. The runtime
    puts `model.tools` first, then `toolIds` in order, then `toolRefs`; the
    check builds inline tools in that same order.
- **Tool mocks fail closed.** Function tools are mocked by `function.name`,
  `apiRequest` tools by their top-level `name`. A tool the scenario doesn't
  mock answers `{"error":"vapi-gitops-ci: <tool> is not mocked in this
  scenario"}`, and the report lists it as "unmocked tool called". A scenario
  mock with `enabled: false` is replaced by that error.
- **Hook-fired tools bypass scenario mocks.** Scenario `toolMocks` apply on
  the LLM tool-call path; tools fired from an assistant's `hooks[].do[]`
  probably don't consult them. Their safeguard is the dead server: expect an
  error result for them in transcripts, not a mock.
- **Servers are replaced, never deleted.** Every assistant and function tool
  gets `server: https://vapi-gitops-ci.invalid` (1 s timeout) and
  `serverMessages: []`. A *deleted* server falls back to the phone number's
  or the org's server URL, which would leak the conversation.
- **Transfers can't happen.** `transferCall` becomes a mocked dead-server
  function under the same name. A scenario that needs a real transfer fails.
- **What still reaches real systems** in the run org: custom LLM, voice and
  transcriber providers, org-wide and assistant monitors, and
  `observabilityPlan` exports. Use a dedicated CI org (`runOrg`) to avoid
  them.
- **Over chat**, `messages-with-audio` judges and scenario `hooks` don't
  work, and a scenario with no required text judge can't fail; the build
  refuses all three.
- **Run items echo the scenario.** `metadata.scenario.toolMocks` includes the
  default error mocks whether or not a tool was called; read tool results
  from `metadata.call.messages` (`tool_calls` carry the ids and names,
  `tool_call_result` the answers by `toolCallId`).
- **Replays go inline too.** The run API accepts an inline
  `transcriptReplay` and applies the checks that run when a scenario is
  saved, so the 400s match save's (see
  [Recording replays](#recording-replays)). Before that change it refused
  one ("An inline scenario cannot use transcriptReplay"), and a check had to
  run the saved copy instead of the branch's.
- **Runs are named by their entries.** The run API has no run-level name.
  The dashboard's runs table (and the runs list's `summary.source.name`)
  shows the entries' shared `name` when every entry has the same one (2 or
  more), a single entry's name, and otherwise "API run". A check's `label`
  sets every entry's name for that reason.

## Recording replays

A scenario with `transcriptReplay` plays a fixed recording into the target
as the caller, and scores the target's transcript against an answer key:
word error rate (WER) and each key value's verdict (`exact` or not). It
tests the target's transcriber.

```yaml
name: "Recording replay: tricky drug names"
evaluations:
  - metric: wer
    comparator: "<="
    value: 0.1
    required: true
transcriptReplay:
  recordingUrl: https://raw.githubusercontent.com/<owner>/<repo>/<commit-sha>/recordings/drug-names.wav
  answerKey:
    transcript: >-
      Hello? My name is Priya Raman. I need refills on levothyroxine and metformin.
    keyValues:
      - value: levothyroxine
        required: true
      - value: metformin
        acceptedVariants: [metphormin]
        required: true
```

- **Results are in `results.transcriptEvaluation`**, not
  `results.evaluations` (which is empty): `wer`, `evaluations[]` (each with
  `metric`, `expectedValue`, `actualValue`, `passed`, `required`) and
  `keyValues[]` (`index`, `value`, `verdict`, `required`). A key value is
  required only when it says `required: true`. For HIPAA, PCI and
  zero-data-retention orgs, `value` is absent and only an `answerKeyUrl` can
  be saved.
- **Replays run inline or saved**, and the org must be in the replay
  rollout. Inline or saved, a replay needs the voice transport and a single
  assistant target, takes only `wer` metric evaluations, and takes no
  `hooks` or `latencyExpectations`. Omitted `instructions` and
  `evaluations` are stored as `''` and `[]`.
- **Host the recording at a fixed public URL**, and keep it fetchable for
  every future run. Presigned call-recording links expire after 30 minutes,
  and Vapi's file store rejects audio. A URL pinned to a commit SHA works.
  A public URL is readable by anyone, so use synthetic or de-identified
  audio only (never a real caller's recording), and keep tokens and signed
  query strings out of `recordingUrl`.
- **Write the answer key in the transcriber's style.** The WER normalizer
  doesn't map number words to digits. Deepgram nova-3 writes "March
  fourteenth, 19 85" and reads phone digits out singly, so spell numbers the
  way the transcriber does, or keep them out of required key values.
- **Open the recording with "Hello?" and a pause** (about 7 s) before the
  content. A replayed assistant greets only after it hears the caller, and
  the transcriber drops the caller's audio while the assistant speaks.
  A platform fix that keeps the caller audible through the greeting merged
  on 2026-12-02; once it has shipped, the pause may no longer be
  needed.

## Latency budgets

A scenario's `latencyExpectations` set per-metric budgets for voice runs:

```yaml
latencyExpectations:
  - metric: turn          # end of caller speech to start of assistant speech
    aggregation: median
    thresholdMs: 1500
  - metric: model
    aggregation: median
    thresholdMs: 1000
    required: false       # reported, but doesn't fail the simulation
```

- Results are in `results.latencyEvaluations[]`: `metric`, `aggregation`,
  `thresholdMs`, `actualMs` (absent when nothing was measured) and `passed`.
  `required` defaults to true.
- **Chat records no latency.** Over chat every expectation comes back
  `isSkipped: true` with `passed: false`. Neither the platform nor the
  verdict counts a skipped one as a failure.
- A required budget with no measurement fails. Set budgets from a real run
  with some headroom (about 50% above a production median is a reasonable
  start), and make the component metrics (`model`, `voice`, `transcriber`)
  `required: false` to show where the time goes without failing on them.

## Background noise for a simulated caller

A personality's `assistant.backgroundSound` mixes noise into the simulated
caller's audio, to test the target with a noisy line (voice only). The
bundled sounds are `office`, `white-noise`, `city`, `crowd` and `farm`, or a
URL to an audio file.

## Simulations (`/eval/simulation`)

### Create simulation — `POST /eval/simulation`

```jsonc
{
  "name": "Eligible Path with Confused User",   // optional, max 80
  "scenarioId": "uuid",                          // required
  "personalityId": "uuid",                       // required
  "path": "clients/acme"                         // optional
}
```

**Response 201** — full `Simulation` (id, orgId, scenarioId, personalityId, name, path, createdAt, updatedAt).

### List simulations — `GET /eval/simulation`

Query params:

| Param | Type | Notes |
|-------|------|-------|
| `limit` / `page` | int | Triggers paginated response when present |
| `idAny` | csv of uuids | Filter to specific simulation IDs |
| `standaloneOnly` | bool | Only simulations not in a suite |

Returns `Simulation[]` (or `{ data, total, limit, page }` paginated shape if pagination params are passed).

### Get / Update / Delete

- `GET /eval/simulation/:id` → `Simulation`
- `PATCH /eval/simulation/:id` → `Simulation` (body: any of `name`, `scenarioId`, `personalityId`, `path`)
- `DELETE /eval/simulation/:id` → `Simulation`

### Concurrency — `GET /eval/simulation/concurrency`

Returns the org's voice-simulation concurrency budget:

```jsonc
{
  "orgId": "uuid",
  "concurrencyLimit": 20,        // total call slots; voice sims use 2 each (tester + target)
  "activeSimulations": 6,         // call slots in use right now
  "availableToStart": 7,          // (concurrencyLimit - activeSimulations) / 2
  "createdAt": "2026-04-01T...",
  "updatedAt": "2026-04-15T...",
  "isDefault": true               // true if no override row → using platform default
}
```

> Voice simulations consume **two** call slots each (one for the tester, one for the target). Chat-mode simulations don't pull from voice concurrency in the same way — see existing gotchas section above.

> **Known issue:** this route is currently shadowed by `GET /eval/simulation/:id` (declared first), so it returns `400 "id must be a valid UUID"`. Until that is fixed, budget from the numbers above (two slots per voice sim) and see [Batch voice sims](#batch-voice-sims-the-simulation-cluster-runs-out-of-call-workers).

---

## Scenarios (`/eval/simulation/scenario`)

### Create scenario — `POST /eval/simulation/scenario`

```jsonc
{
  "name": "Health Enrollment - Eligible Path",     // required, max 80
  "instructions": "You are calling to enroll...",  // required, max 10000
  "evaluations": [                                 // required, min 1
    {
      "structuredOutputId": "uuid",                // OR structuredOutput inline (exactly one)
      "comparator": "=",                           // = != > < >= <=
      "value": true,                               // string | number | boolean
      "required": true                             // optional, default true
    }
  ],
  "hooks": [                                       // optional; voice sims only
    { "on": "call.started", /* ... */ },
    { "on": "call.ended",   /* ... */ }
  ],
  "targetOverrides": {                             // optional AssistantOverrides
    "variableValues": { "customerName": "Alice" }
  },
  "toolMocks": [                                   // optional
    { "toolName": "lookupAccount", "result": "...", "enabled": true }
  ],
  "path": "clients/acme"
}
```

**Evaluation rules** (enforced server-side):

- Inline `structuredOutput.schema.type` MUST be a primitive: `string`, `number`, `integer`, `boolean`. Objects and arrays are rejected.
- `comparator` allowed values depend on schema type: booleans/strings only support `=` and `!=`; numbers/integers support all six.
- Exactly one of `structuredOutputId` or `structuredOutput` per evaluation item.

**Response 201** — full `Scenario`.

### List / Get / Update / Delete

- `GET /eval/simulation/scenario` (query: `limit`, `page`, `idAny`, `name`)
- `GET /eval/simulation/scenario/:id`
- `PATCH /eval/simulation/scenario/:id` (any subset of the create fields)
- `DELETE /eval/simulation/scenario/:id`

---

## Personalities (`/eval/simulation/personality`)

### Create personality — `POST /eval/simulation/personality`

```jsonc
{
  "name": "Confused Carl",            // required, max 80
  "assistant": { /* CreateAssistantDTO */ },  // required — full assistant config
  "path": "personas/confused"
}
```

> Only `assistant.model.messages[0].content`, plus voice/model/transcriber, is used for the tester. Extra system messages are ignored. An `endCall` tool is auto-appended if missing. (See "How Personalities Work" above.)

**Response 201** — full `Personality`. Note `orgId` may be `null` for Vapi-provided defaults that are visible to all orgs.

### List / Get / Update / Delete

- `GET /eval/simulation/personality`
- `GET /eval/simulation/personality/:id`
- `PATCH /eval/simulation/personality/:id` — body fields all optional: `name`, `assistant`, `path`
- `DELETE /eval/simulation/personality/:id`

### Vapi default personalities are immortal (and noisy on `--force` push)

**What actually happens:** Every Vapi org is auto-seeded with 7 stock simulation personalities — `confused-carl`, `decisive-derek`, `emotional-eva`, `impatient-irene`, `multitasking-maya`, `rambling-roger`, `skeptical-sam` — with predictable UUIDs of the form `a0000000-0000-4000-8000-00000000000<n>`. Their `orgId` is `null` (the "Vapi-provided defaults" referenced above). The platform refuses to delete them: `DELETE /eval/simulation/personality/:id` returns **HTTP 404** with the error string `Personality <uuid> not found or is a Vapi default (cannot be deleted)`.

**Why it matters for gitops:** in a freshly-scaffolded org (no local `simulations/personalities/` directory), the engine sees these 7 personalities as orphans on every push — "exist on the dashboard, not in local files." Without `--force` this is just log noise. With `--force`, the push halts on the FIRST delete attempt against an immortal default and exits non-zero, before reaching any legitimate orphans you actually wanted to clean.

**Also note:** `.vapi-ignore` is now **bidirectional** (symmetric on pull, push, and orphan-detect). Adding `simulations/personalities/**` to `.vapi-ignore` quiets future pulls from materializing the defaults locally AND orphan-protects them: ignored ids are excluded from the "pending deletions" sweep and a `🚫 personalities/<id> retained (matched .vapi-ignore — orphan-protected)` line is emitted instead. `--force` does NOT override this — the orphan-protect always wins. A resource that references an ignored resource is a hard validation error; `--strict` push aborts before any API call.

**Recommendations:**
1. **Skip `--force` against fresh orgs** that haven't had their stock fixtures touched. The pending-deletions warning is harmless without `--force`.
2. **To clean other orphans (real assistants, tools you removed locally) without tripping on defaults**, delete them via direct API call instead of `--force`:
   ```bash
   curl -X DELETE -H "Authorization: Bearer $VAPI_PRIVATE_API_KEY" \
     https://api.vapi.ai/assistant/<orphan-uuid>
   ```
   Then `npm run pull -- <org> --bootstrap` to refresh state. This bypasses the engine's "delete all orphans" loop entirely.
3. **Possible engine improvement:** the orphan-deletion sweep could skip resources whose `orgId === null` (the canonical "Vapi default" marker) or maintain a hardcoded UUID skiplist matching `a0000000-0000-4000-8000-00000000000<n>`. Until that lands, the workarounds above are the operational path.

---

## Simulation Suites (`/eval/simulation/suite`)

### Create suite — `POST /eval/simulation/suite`

```jsonc
{
  "name": "Checkout Flow Tests",                 // required, max 80
  "simulationIds": ["uuid", "uuid"],             // required
  "slackWebhookUrl": "https://hooks.slack.com/...", // optional
  "path": "clients/acme"
}
```

**Response 201** — full `SimulationSuite` (privileged fields + `simulationIds`).

### List / Get / Update / Delete

- `GET /eval/simulation/suite` (query: `limit`, `page`)
- `GET /eval/simulation/suite/:id`
- `PATCH /eval/simulation/suite/:id` — `simulationIds` is **replace** semantics (not merge)
- `DELETE /eval/simulation/suite/:id`

---

## Simulation Runs (`/eval/simulation/run`)

This is the unified executor. A "run" is a batch — it expands into many `runItem`s (one per simulation × iteration).

### Create run — `POST /eval/simulation/run`

```jsonc
{
  "simulations": [
    // Mode A: existing simulation
    { "type": "simulation", "simulationId": "uuid" },

    // Mode B: existing scenario + inline personality (mix-and-match)
    {
      "type": "simulation",
      "scenarioId": "uuid",
      "personality": { /* CreatePersonalityDTO */ },
      "name": "Optional name"
    },

    // Mode C: fully inline
    {
      "type": "simulation",
      "scenario": { /* CreateScenarioDTO */ },
      "personality": { /* CreatePersonalityDTO */ }
    },

    // Mode D: expand a suite
    { "type": "simulationSuite", "simulationSuiteId": "uuid" }
  ],
  "target": {
    // discriminated by type
    "type": "assistant",   // OR "squad"
    "assistantId": "uuid"  // OR provide inline `assistant` (CreateAssistantDTO)
  },
  "iterations": 3,                          // optional, default 1
  "transport": {
    "provider": "vapi.websocket"            // OR "vapi.webchat"
  }
}
```

**Per-entry constraints**:

- For each of `scenario`/`personality`: pass **either** the ID **or** the inline object — never both.
- If `simulationId` is set, the inline / `scenarioId` / `personalityId` fields are ignored.
- `simulationSuite` entries are expanded server-side into one entry per simulation in the suite.

**Transport behavior**:

- `vapi.websocket` → full voice STT/TTS pipeline (use for latency, realistic eval)
- `vapi.webchat` → text-only (faster, cheaper); audio-only evaluations are auto-skipped (see chat-mode gotcha)

**Response 201** — `SimulationRun`:

```jsonc
{
  "id": "uuid",
  "orgId": "uuid",
  "status": "queued",                          // queued | running | ended
  "simulations": [...],                        // echoed back
  "target": {...},
  "iterations": 3,
  "transport": { "provider": "vapi.websocket" },
  "queuedAt": "2026-04-27T...",
  "startedAt": "2026-04-27T...",               // optional
  "endedAt": "2026-04-27T...",                 // optional
  "endedReason": "completed",                  // optional
  "itemCounts": {                              // aggregate of run items
    "total": 9, "passed": 7, "failed": 1,
    "running": 0, "queued": 0, "canceled": 1
  },
  "createdAt": "...",
  "updatedAt": "..."
}
```

The **create** response (`CreateSimulationRunResponse`) also carries two fields nothing else returns:

- `url` — the dashboard link to this run. `GET /eval/simulation/run/:id` does **not** return it, so read it from the create response.
- `simulationRunItemIds` — one id per item queued (simulations × iterations), i.e. how many items the run should end with.

A run has **no `results` field**. Pass/fail lives in `itemCounts` and on the items themselves (`GET …/item`, below). Creating a run queues paid work before the response returns, so a 5xx on create may still have started it — don't blindly retry the POST.

### How `npm run sim` decides pass/fail

`src/sim-result.ts` (`simRunVerdict`) reports **passed** only when all of these hold; otherwise **failed** (any failed item) or **incomplete**:

- the run `ended` and has `itemCounts`, with `total` equal to the number of items created (`simulationRunItemIds`) and greater than 0;
- nothing is `queued`, `running` or `canceled`, and `passed === total`;
- every item was fetched, is `passed`, and has at least one **required** evaluation that wasn't skipped (the all-skipped trap from the chat-mode gotcha above). For a recording replay, a required metric that was measured or a required key value counts; for latency, a required budget that was measured and not skipped counts.

A failed item lists each required judge, replay metric (expected vs actual), required key value that wasn't `exact`, and required latency budget over its threshold or not measured. An item that failed with none of those shows its `failureReason`, such as a recording that couldn't be fetched.

Exit codes: 0 passed, 1 failed, 2 usage error, 3 incomplete (timeout, Ctrl-C, canceled items, results that never arrived). On timeout or Ctrl-C the run is canceled.

### List runs — `GET /eval/simulation/run`

Query params:

| Param | Type | Notes |
|-------|------|-------|
| `limit` / `page` | int | Pagination |
| `status` | enum | `queued` / `running` / `ended` |
| `filterStatus` | enum | Aggregate result: `passed` / `failed` / `running` |
| `targetType` | enum | `assistant` / `squad` |
| `targetId` | uuid | Filter to runs against this target |

### Get / Cancel run

- `GET /eval/simulation/run/:id` → `SimulationRun`
- `PATCH /eval/simulation/run/:id` → cancels the run **and** all its queued items. No body required. Returns 400 `Run has already ended` for an ended run and 409 when a concurrent cancel wins; both mean "nothing left to cancel".

---

## Simulation Run Items (sub-resource of run)

Run items are system-managed — there's no create/update API for users; they're produced when a run starts.

### List run items — `GET /eval/simulation/run/:id/item`

Query params: `limit`, `page`, `simulationId`, `runId`, `status` (`queued` | `running` | `evaluating` | `passed` | `failed` | `canceled`).

Response shape depends on the query: **with** `limit` or `page` it's paginated (`{ results, metadata: { totalItems, itemsPerPage, currentPage } }`, `limit` up to 1000); **without** them it's a bare array. Pages are ordered only by creation time and a run's items share it, so OFFSET pages can overlap — dedupe by `id`. Items can also lag the run: a run can be `ended` while an item is `passed` but its `results` aren't written yet.

### Get a run item — `GET /eval/simulation/run/:id/item/:itemId`

**Response** — `SimulationRunItem` is rich; the highlights:

```jsonc
{
  "id": "uuid",
  "orgId": "uuid",
  "runId": "uuid",
  "simulationId": "uuid",
  "scenarioId": "uuid",        // resolved at run creation
  "personalityId": "uuid",     // resolved at run creation
  "callId": "uuid",            // the call placed against the target
  "sessionId": "uuid",         // present for chat-mode runs
  "status": "passed",          // queued | running | evaluating | passed | failed | canceled
  "iterationNumber": 2,        // 1-indexed
  "queuedAt": "...", "startedAt": "...", "completedAt": "...",
  "failedAt": "...", "canceledAt": "...",
  "failureReason": "string up to 2000 chars",
  "configurations": { "transport": { "provider": "vapi.websocket" } },
  "metadata": {
    "assistant": { /* snapshot at run-creation time */ },
    "squad": { /* if target was a squad */ },
    "scenario": { /* snapshot */ },
    "personality": { /* snapshot */ },
    "simulation": { /* snapshot */ },
    "call": {
      "transcript": "string",
      "messages": [/* OpenAI-format messages */],
      "recordingUrl": "https://...",
      "monitor": { "listenUrl": "wss://..." }   // live-listen during run
    },
    "hooks": { /* per-event hook execution state */ }
  },
  "results": {
    "passed": true,
    "evaluations": [
      {
        "structuredOutputId": "uuid" /* or "inline" */,
        "name": "goal-achieved",
        "comparator": "=",
        "expectedValue": true,
        "extractedValue": true,
        "passed": true,
        "required": true,
        "error": "string",       // optional, on extraction failure
        "isSkipped": false,
        "skipReason": "string"   // e.g. "audio-only eval in chat mode"
      }
    ],
    "latencyMetrics": {
      "turnCount": 12,
      "avgTurn": 1850, "avgTranscriber": 320, "avgModel": 850,
      "avgVoice": 410, "avgEndpointing": 270   // all milliseconds
    }
  },
  "improvementSuggestions": { /* see generate endpoint below */ },
  "hooks": [/* call.started / call.ended hook configs */],
  "createdAt": "...", "updatedAt": "..."
}
```

> **Snapshots are immutable**. Editing the source scenario/personality after a run does NOT change historical run items — debug against the snapshot in `metadata`.

### Cancel a run item — `PATCH /eval/simulation/run/:id/item/:itemId`

Validates the item belongs to the run, then cancels the item. Returns the updated `SimulationRunItem`.

### Generate improvement suggestions — `POST /eval/simulation/run/:id/item/:itemId/generate`

AI-generates suggestions for failed items. Cached per item; pass `?force=true` to regenerate.

**Response**:

```jsonc
{
  "analysis": "Why the evaluations failed (summary)",
  "systemPromptSuggestions": [
    { "issue": "Agent didn't confirm identity", "suggestion": "Add a verification step..." }
  ],
  "toolSuggestions": [
    { "issue": "...", "suggestion": "..." }
  ],
  "scenarioSuggestions": [
    { "issue": "...", "suggestion": "..." }
  ],
  "suggestedSystemPrompt": "Full revised prompt if major changes are needed"  // optional
}
```

---

## AI Scenario Generation (`/eval/simulation/scenario/generate`)

### Generate scenarios — `POST /eval/simulation/scenario/generate`

Provide **exactly one** of `assistantId` or `squadId`:

```jsonc
{ "assistantId": "uuid" }
// OR
{ "squadId": "uuid" }
```

**Response 201**:

```jsonc
{
  "scenarios": [
    {
      "name": "Short descriptive name",
      "instructions": "Tester instructions",
      "category": "happy_path",          // happy_path | edge_case | failure_mode
      "reasoning": "Why this scenario is valuable"
    }
  ],
  "coverageNotes": "Summary of test coverage"
}
```

> The generator returns scenario *drafts* — they are **not** persisted. Take the output and `POST` to `/eval/simulation/scenario` to save the ones you want.

> Throws `400` if neither `assistantId` nor `squadId` is supplied; `404` if the referenced target doesn't exist in the caller's org. Also subject to a feature-flag gate (`simulationEnsureEnabled`) — `403` if simulations aren't enabled for the org.

---

## Auth, Scopes, and Errors

- **Bearer token**: any private API key, or an org-scoped JWT.
- **CASL subjects** used for authz:
  - Read/create/update/delete simulation, scenario, personality, suite → `TEST_SUITE`
  - Read/create/update run + run items → `TEST_SUITE_RUN`
- **403** if the org doesn't have simulations enabled (feature flag).
- **404** for any cross-org access attempt — the service filters by `orgId` from `RequestContext`, so foreign IDs look the same as missing IDs.
- **400** on validation: missing required fields, non-primitive eval schemas, `simulationId` *and* inline scenario together, etc.
