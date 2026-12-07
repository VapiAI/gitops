# Vapi GitOps — Engine Improvements Log

> **MAINTENANCE DIRECTIVE FOR CONTRIBUTORS (humans and AI agents):**
> This file is the running log of friction, footguns, and improvement ideas
> for the gitops engine in this template repo. It is the upstream source of
> truth — every customer fork inherits it on clone, and every customer log
> entry that surfaces an upstream-relevant gap eventually lands here.
>
> **When you discover ANY of the following, add an entry to this file in the
> same change:**
> - A push/pull/apply behavior that surprises a user or causes data loss
> - A footgun in `src/*.ts` that isn't documented in `AGENTS.md` or `docs/learnings/`
> - A missing safety rail (no drift detection, no dry-run, no rollback, etc.)
> - A coordination problem (concurrent edits, dashboard-vs-local divergence)
> - A workflow-level recommendation that emerged from real customer work
>
> **Format:** each entry uses the **Problem → Current behavior → Risk →
> Current mitigation → Possible fix → Status** structure (see "Entry
> template" below). Date the entry. Link to relevant source files / PRs
> with line references so future readers can verify your claims.
>
> **Two evidence rules keep this file trustworthy:**
> - **Verified current behavior** — confirmed in this repo (source, scripts,
>   or docs) and cited directly.
> - **Needs platform validation** — engine-side behavior verified, but the
>   corresponding Vapi platform capability is still unknown. Label any
>   platform-side claim that hasn't been confirmed.
>
> **When a fix lands**, mark the entry `[RESOLVED YYYY-MM-DD] (#<PR-number>)`
> at the top of the entry — don't delete it. The history is the point.

---

## Push write-plan preflight [RESOLVED 2026-11-20]

- **Problem:** Push is not atomic: a 400 on a later payload can leave earlier
  resources applied and the org partially updated.
- **Current behavior:** Verified in `src/push.ts`: validation now gates all
  selected writes and local auto-applied dependencies before orphan deletion
  or POST/PATCH. `src/push-plan.ts` computes this plan without API calls.
- **Risk:** Previously, known error-severity findings only warned unless
  `--strict` was set. Unknown API-side errors can still leave partial writes;
  this is preflight validation, not a remote transaction.
- **Current mitigation:** Default preflight (also in dry-run) blocks planned
  errors and unresolved credential names. `--strict` also blocks errors in
  unrelated local resources. Bootstrap pulls before the gate only read remote
  state.
- **Possible fix:** Extend offline validators as new API rejection cases are
  discovered; true atomicity would require platform transaction support.
- **Status:** Resolved for known validation findings; covered by local HTTP
  stub tests in `tests/push-preflight.test.ts` asserting zero remote mutations.

## How to read this file

Sections are ordered by **severity / blast radius**, not by date discovered.
Within each entry:

- **Problem** — one-sentence statement of what's wrong.
- **Current behavior** — what the engine actually does today, with code
  references so the next person can verify.
- **Risk** — what can go wrong in real workflows.
- **Current mitigation** — what users should do today to avoid the problem.
- **Possible fix** — sketch of an engineering change.
- **Status** — open / partially mitigated / resolved.

## Triage at a glance

**Statuses below reflect the state at the tip of each PR. Subsequent PRs in
this stack flip rows from `Open` to `RESOLVED` as they land — the cell tells
you which stack PR closes the row.**

| #   | Title                                                    | Why it matters                                     | Depends on | Status                            |
| --- | -------------------------------------------------------- | -------------------------------------------------- | ---------- | --------------------------------- |
| 1   | `push` drift detection                                   | Prevent silent overwrites of dashboard edits       | #4         | RESOLVED 2026-04-30 (Stack G)     |
| 2   | `apply` same-file conflict                               | `apply` drops concurrent same-file dashboard edits | #4         | Partial — Stack G GET on push     |
| 3   | Rollback                                                 | Current undo can clobber newer live changes        | #4, #5     | RESOLVED 2026-04-30 (Stack H)     |
| 4   | State schema content hashes                              | Architectural unlock for #1, #2, #3, #6, #7        | None       | RESOLVED 2026-04-30 (Stack F)     |
| 5   | `push --dry-run`                                         | Cheapest operator-safety win                       | None       | RESOLVED 2026-04-30 (Stack C)     |
| 6   | API-level optimistic concurrency                         | Server-side conflict rejection                     | Platform   | Deferred (Stack I, gated)         |
| 7   | Voice edits drop pronunciation-dictionary attachments    | Silent regression on Cartesia + 11labs voice edits | #4         | RESOLVED 2026-04-30 (Stack G)     |
| 8   | Dashboard prompt edits can in-place duplicate the prompt | Two stacked prompt versions = stitched output      | None       | Partial — Stack D heuristic       |
| 9   | Provider-specific voice schema mismatch (push 400)       | `voice.speed` vs `voice.generationConfig.speed`    | None       | RESOLVED 2026-04-30 (Stack D + A) |
| 10  | Targeted assistant push mints duplicate tools            | Re-pushing assistant duplicates `end-call-*` tools | #4         | RESOLVED 2026-05-06 (#23)         |
| 11  | Bidirectional SO ↔ assistant lockstep has no validation  | One-sided edits silently inconsistent              | None       | RESOLVED 2026-04-30 (Stack D)     |
| 12  | State file accumulates UUIDs without source files        | Silent gitops drift                                | None       | Partial                           |
| 13  | `.agent/` and `.claude/handoffs/` not gitignored         | `git add -A` sweeps PII handoff scratch            | None       | RESOLVED 2026-04-30 (Stack A)     |
| 14  | Multi-file push undocumented                             | Discoverability                                    | None       | RESOLVED 2026-04-30 (Stack A)     |
| 15  | Scoped push rewrites entire state file                   | Pre-existing drift sweeps into focused commits     | #4         | RESOLVED 2026-04-30 (Stack J)     |
| 16  | No CLI runner for simulation suites                      | Engine pushes them, can't run them                 | None       | RESOLVED 2026-04-30 (Stack E)     |
| 17  | State file key-order churn produces noisy diffs          | Reorderings hide real changes                      | None       | RESOLVED 2026-04-30 (Stack B)     |
| 18  | Structured-output `name` capped at 40 chars (no warning) | Push fails partway after partial application       | None       | RESOLVED 2026-04-30 (Stack D)     |
| 19  | No `maxTokens` floor warning for tool-using assistants   | `maxTokens: 1` bricks the assistant silently       | None       | RESOLVED 2026-04-30 (Stack D)     |
| 20  | Prompt vocabulary leaks into TTS                         | `Reason.` becomes verbal contaminant               | None       | Partial — Stack D heuristic       |
| 21  | `.vapi-ignore` was pull-only (push could silently delete) | `--force` push DELETEd dashboard-only opt-outs    | None       | RESOLVED 2026-05-11 (#TBD)        |
| 22  | Dashboard rename recreated the local file (duplicate per UUID) | Duplicate files after dashboard renames       | None       | RESOLVED (see entry)              |
| 23  | Phantom `both-diverged` (canonicalization + agree-gate)  | Untouched resources blocked on first push          | None       | RESOLVED 2026-06-03 (#TBD)        |
| 24  | Bare `push` is too easy to use as the deploy path        | Raw push skips apply's validate+pull safety        | None       | Open — mitigated by per-resource drift gate |
| 25  | Interactive flows lack automated coverage                | Picker/conflict-prompt regressions ship silently   | None       | Open — scheduled for the test-update iteration |
| 26  | Rollback is snapshot replay, not transaction rollback     | Creates/deletes/state drift are not fully undone   | #3         | Open — document/plan transactional rollback     |
| 27  | List endpoints read one unpaginated page at a time        | >100-resource fleets got truncated orphan detection | None       | RESOLVED 2026-08-01 (consumers gap open)        |
| 28  | Handoff tools 400 on first push into an empty org          | Push aborts before the assistant-linking pass runs  | None       | RESOLVED 2026-08-01                             |
| 29  | SO linking sent filtered `assistantIds` arrays              | Silent unlink of live-but-untracked assistants      | None       | RESOLVED 2026-08-03 (#51)                       |
| 30  | Tool-linking pass could PATCH a raw assistant slug          | Mid-push 400 naming the wrong resource              | None       | RESOLVED 2026-08-03 (#51)                       |
| 31  | Unresolved references handled 3 inconsistent ways, no dangling-ref check | Same authoring mistake, three different failure modes | None | Mitigated 2026-10-03 (#77): validate/apply/CI block it; plain push only warns |
| 32  | Test suite never ran in CI; 20 tests rotted after the hash store | Regression guards for #22/#23 silently stopped running | None | RESOLVED 2026-09-30 (#56)                      |
| 33  | `npm run sim` reported every run as passed                | A failing suite exited 0 — false green             | None       | RESOLVED 2026-10-01                             |
| 34  | No pre-merge simulation signal; simulations only tested what was deployed | A PR that breaks an agent merges green           | #33        | RESOLVED 2026-10-01                             |
| 35  | A failed promotion pushed nothing, not even state       | git lost track of resources already on the platform | None       | RESOLVED 2026-10-01                             |
| 36  | `cleanup` deletes resources excluded by `.vapi-ignore`   | A destructive cleanup can delete resources another team owns | None       | RESOLVED 2026-10-03                             |
| 37  | Resource validation ran only at deploy time, after merge | A config `apply` refuses could merge and block deploys and promotion | #32        | RESOLVED 2026-10-03 (#76)                       |
| 38  | Promotion can't carry a simulation that uses a stock personality by UUID | Gated orgs, and any promoted tests, need local personality files | None       | Open                                            |
| 39  | Engine state looked like temp files and sat in three places | Deleting the state file makes the next push duplicate every resource | None       | RESOLVED 2026-11-17 (#97)                |
| 40  | Nothing checked a `credentialIds` list against the keys an org has saved | A list that hides the org's own key runs the call on Vapi's key, silently | None       | RESOLVED 2026-11-17 (#96)                |
| 41  | Shared prompt text and config had no home, and pull would erase any include marker | Repeated paragraphs drift apart across assistants and orgs | None       | RESOLVED 2026-11-16 (#94)                |
| 42  | An org with no credentials is re-bootstrapped on every push, which disables the drift check | A dashboard edit is overwritten without a warning in such an org | None       | Open                                     |
| 47  | A version pointer looked like a config edit | Version-only publishes and rollbacks report false drift | None | Implemented |

**Active backlog after cleanup:** `#2`, `#6`, `#8`, `#12`, `#20`, `#24–#26`, `#31`, and the open remainder of `#27` (wiring the listing-completeness verdict into push/delete/audit, and moving `cleanup.ts` onto the shared pager). Resolved entries stay in this file as historical incident notes per the maintenance directive; stale superseded backlog rows are not duplicated.

---

## 1. `push` has no drift detection — silently overwrites concurrent dashboard edits

**Discovered:** a customer fork's `improvements.md` log (2026-04-17)

### Problem

`npm run push -- <env>` blindly `PATCH`es the local payload onto the
platform without checking whether the platform's current state matches what
we last pulled. If anyone else (a teammate, a customer, an automation)
edits the same resource on the dashboard between our last pull and our
push, their change is silently overwritten with no warning.

### Current behavior (Verified)

The push code path is a straight `PATCH /resource/{uuid}` with the full
local payload — no `If-Match` header, no version field comparison, no
fetch-then-diff. See `src/push.ts:73-79` and `src/api.ts:65-71` (no
conditional-write headers anywhere in the request path). The state file
(`.vapi-state.<env>.json`) only stores identity mappings (`name → UUID`)
— no content hashes, no version numbers, no timestamps.

### Risk

A teammate dashboard-edits a prompt during a live test; you push your
unrelated branch and their edit disappears. A customer success rep updates
business hours via the dashboard; the next gitops push silently reverts
it. A `git revert + push` rollback inherits the same problem — it
overwrites whatever's currently live, not just the change being reverted.

### Current mitigation

Use `npm run apply -- <env>` (`pull → push`) instead of bare `push`. The
`pull` step is git-aware and preserves locally-modified files while
pulling fresh state for everything else (see #2 for the residual same-file
conflict case). Bare `push` should be reserved for environments where you
know nobody else touches the dashboard.

### Possible fix

1. **Content-hash drift detection.** Store sha256 of the platform's
   last-known content per resource in `.vapi-state.<env>.json`. On push,
   GET the current platform version, hash it, refuse to push if the hash
   doesn't match — surface the diff and require an explicit
   `--overwrite` flag. Depends on #4.
2. **Server-side ETag / If-Match.** See #6.
3. **Pre-push diff (poor man's version of #1).** Run a `pull --dry-run`
   before push and show the user what's about to change — partial
   mitigation only.

### Status

**Open.** Targeted by **Stack G** (drift detection); depends on **Stack F**
(state schema). Mitigated by `apply -- <env>` for the non-same-file case.

---

## 2. `apply` (pull → push) silently drops dashboard edits to files modified locally

**Discovered:** a customer fork's log (2026-04-17)

### Problem

`pull` uses `git status --porcelain` to identify locally-modified files
and **preserves the local version**, dropping the platform's version of
those files entirely. There's no warning that the platform's version
differs from what your local file was based on.

### Current behavior (Verified)

`src/pull.ts:117-135` (`getLocallyChangedFiles()`) and `src/pull.ts:705-735`
(the preserve-local-on-pull branch). The "preserved" message in
`src/pull.ts:887-896` tells you the count but not whether the platform's
version of that same file diverged from your branch point. There's no
3-way merge — local wins by default.

### Risk

You edit `assistants/foo.md` locally. A teammate edits the same
`assistants/foo.md` on the dashboard. You run `apply`. Pull preserves your
local version with no warning that the dashboard had a different version,
then push overwrites the dashboard with yours. Their change is lost.

### Current mitigation

Coordinate on shared resources. Always commit before pushing so git
history at least preserves your version cleanly. After any known
dashboard-side change, run `pull` first so the conflict surfaces as a
`git diff` rather than a silent overwrite.

### Possible fix

Same as #1: with content-hash drift detection (#4), `pull` could detect
the same-file conflict and either refuse to preserve (requiring
`--keep-local <file>` resolution), or write the platform's version to a
sibling `.platform.yml` for manual 3-way merge.

### Status

**Open.** Targeted by **Stack G**.

---

## 3. No rollback command — `git revert + push` inherits all of #1's problems

**Discovered:** a customer fork's log (2026-04-17)

### Problem

The README documents the rollback strategy as `git revert + push`. That
restores local content to a previous git state, but it does **not**
restore a known platform snapshot. The subsequent push still has all the
drift problems above, so a "rollback" can clobber unrelated dashboard
edits made since the bad deploy. There is also no engine-level snapshot
of what was sent.

### Current behavior (Verified)

`package.json` has no `rollback` script. The README still documents
rollback as a git-level revert followed by a push. The platform-side
safety net is the dashboard's Version History feature (manual,
per-resource, dashboard-driven).

### Risk

Rollback is a manual two-step (`git revert <sha>` → `npm run push --
<env>`), with the same overwrite risk as any other push. If the bad push
was never committed locally, there's no clean rollback target in git.

### Current mitigation

Always `git commit` before `push -- <env>`. For mission-critical
resources, note UUIDs so dashboard Version History is reachable.

### Possible fix

**Snapshot-on-push.** Before each PATCH, write the *outgoing* payload AND
the *current platform payload* to
`.vapi-state.<env>.snapshots/<timestamp>/<resource-type>/<id>.json`. Add
`npm run rollback -- <env> --to <timestamp>`.

### Status

**Open.** Targeted by **Stack H**; depends on **Stack F**.

---

## 4. State file is identity-only — no content snapshots

**Discovered:** a customer fork's log (2026-04-17)

### Problem

`.vapi-state.<env>.json` stores `name → UUID` mappings only. It has no
record of the content that was last pulled or pushed for each resource.
This is the architectural reason drift detection isn't possible — the
engine has no "last known platform state" to compare against.

### Current behavior (Verified)

`src/types.ts:5-16` types every section as `Record<string, string>`.
`src/state.ts:10-22` (`createEmptyState()`) and the load/save flow at
`src/state.ts:25-64` carry only identity mappings.

### Risk

Upstream cause of #1, #2, #3, #6, #7, #15. Fixing this enables the
proposed mitigations above.

### Possible fix

Extend the state schema to include content hashes (and optionally last-
pull timestamps and platform-reported version IDs):

```ts
interface ResourceState {
  uuid: string;
  lastPulledHash?: string;     // sha256 of normalized platform payload
  lastPulledAt?: string;        // ISO timestamp
  lastPushedHash?: string;      // sha256 of last pushed payload
  platformVersionId?: string;   // if Vapi exposes one
}
```

The existing `loadState()` merge with `createEmptyState()` (`src/state.ts:48-52`)
makes the additive shape backwards-compatible — legacy string-only
entries can be wrapped at load time.

### Status

**Open.** Targeted by **Stack F** — architectural prerequisite for
G, H, I, J.

---

## 5. No `push --dry-run` / pre-push diff

**Discovered:** two customer forks' logs (2026-04-17/28)

### Problem

There's no way to preview what `push` will change on the platform before
running it. Vapi's dashboard has "Version Preview" for the same purpose;
the engine doesn't have a local equivalent.

### Current behavior (Verified)

`push.ts` has a dry-run concept only for **deletions** — `FORCE_DELETE`
default off → orphaned resources are listed but not deleted (see
`src/push.ts:842`). There is no dry-run for updates or creates.

### Risk

Users cannot validate "is this push doing what I think it's doing"
before it lands on prod. In a multi-customer repo with prod state, an
accidental wide-scope push (e.g. forgetting a file path arg) hits live
assistants. Compounds #1.

### Possible fix

Add `--dry-run` to `src/config.ts`'s `parseFlags()`. At every
`vapiRequest("PATCH"|"POST"|"DELETE", ...)` call site, gate behind
`if (!DRY_RUN)`. Print `[dry-run] would PATCH /assistant/<uuid>` instead.
Skip the state-file write entirely. End-of-run summary: `would create N,
would update M, would delete K`.

### Status

**Open.** Targeted by **Stack C** — cheapest individual fix; partially
mitigates #1, #3, #6.

---

## 6. No optimistic concurrency at the API protocol level

**Discovered:** a customer fork's log (2026-04-17)

### Problem

Even if the engine were perfectly drift-aware locally, true race
prevention still needs help from the write API. If two clients race, the
cleanest outcome is for the server to reject stale writes rather than
letting the last writer win silently.

### Current behavior

**Verified in engine:** mutating requests in `src/api.ts:65-71` send only
auth and content-type headers. No `If-Match` / `If-Unmodified-Since`
anywhere.

**Needs platform validation:** we have not yet confirmed whether Vapi
write endpoints support ETags, `If-Match`, `If-Unmodified-Since`, or any
equivalent optimistic-concurrency mechanism. Until that is verified,
"the engine does not send conditional headers" and "the API does/does
not support them" are separate statements.

### Risk

Two simultaneous gitops pipelines (e.g. a dev pushing and a CI job
deploying) could race on the same resource with no conflict detection at
any layer.

### Current mitigation

None at the API level. The `apply` flow + git coordination is the only
defense.

### Possible fix

1. Confirm whether the API supports `If-Match` / `If-Unmodified-Since`
   on `PATCH /assistant/{id}`, `PATCH /squad/{id}`, etc.
2. If yes: extend `vapiRequest` to accept an optional ETag and have the
   apply functions in `src/push.ts` send the last-known ETag (stored in
   #4's extended state file).
3. If no: file a feature request with Vapi.

### Status

**Deferred pending platform validation (2026-04-30).** Stack I in the
sequenced plan is intentionally not landed in this branch. Implementing
`If-Match` / `ETag` on the engine side without confirming the platform
honors the headers would create dead code that gives a false sense of
safety: pushes would still succeed under races, and the conditional-header
guard would do nothing. Owner: file a feature-request ticket with the Vapi
platform team to confirm support, then ship Stack I behind a flag.

---

## 7. Voice edits drop pronunciation-dictionary attachments (Cartesia + 11labs)

**Discovered:** a customer fork's log (2026-04-19)

### Problem

When a voice configuration changes in the Vapi dashboard, the
pronunciation-dictionary attachment can be **silently removed** from
the resource. Two shapes are affected:

- **Cartesia:** `voice.pronunciationDictId` (single string id) —
  observed dropping on voice-picker edits in the customer log.
- **11labs:** `voice.pronunciationDictionaryLocators` (array of
  `{ pronunciationDictionaryId, versionId }` objects) — the
  documented Vapi shape; the same drift class applies if a
  dashboard edit detaches an entry from the array.

The new voice is selected, but the dictionary attachment is dropped
without warning.

### Current behavior (Verified)

Confirmed for Cartesia by diffing pre/post-customer-edit pulls of the
same squad's `membersOverrides.voice` block — the `pronunciationDictId`
line vanishes on voice change. The 11labs shape is documented at
<https://docs.vapi.ai/assistants/pronunciation-dictionaries> and uses
an array; either array shrink or array clear is the equivalent drift.
Note Cartesia's single-id form is **not** in the Vapi docs but is
accepted as a passthrough to Cartesia's native API.

### Risk

Acronym/brand pronunciation regresses wherever the dictionary was the
only source of truth. Customers compensate by stuffing inline
pronunciation rules into prompts, which is strictly worse. Drift is
invisible until you actually listen to the agent.

### Current mitigation

After any known voice change, immediately verify that the dictionary
attachment is still set:

- Cartesia: `voice.pronunciationDictId` still present.
- 11labs: `voice.pronunciationDictionaryLocators` still has the
  expected entries.

Treat the dictionary attachment as part of the voice's identity during
edits. See `docs/learnings/voice-providers.md`.

### Possible fix

1. **Pull-side warning.** When `pull` materialises a `voice` block that
   loses a previously-tracked dictionary attachment (either the
   Cartesia `pronunciationDictId` or shrinkage in the 11labs
   `pronunciationDictionaryLocators` array), log a warning so the
   removal isn't invisible in the diff. Doesn't need #4.
2. **Push-side warning.** When `push` detects that local has a
   dictionary attachment but platform doesn't, surface a warning
   before applying. Needs #4 + drift detection.
3. **Vapi dashboard fix.** File a feature request to preserve
   dictionary attachments across voice changes (when the new voice
   supports it), or warn the user explicitly.

### Status

**Open.** Targeted by **Stack G** as a provider-aware drift-detection
warning covering both shapes.

---

## 8. Dashboard prompt edits can in-place duplicate the existing prompt

**Discovered:** a customer fork's log (2026-04-19)

### Problem

When a user edits a long prompt in the Vapi dashboard, it's easy to paste
a new version on top of the existing one without first selecting and
removing the old text. The result: the saved prompt contains BOTH the
old and new versions stacked, with internally contradictory instructions.
The agent then follows both sets of rules and produces stitched-together
/ repeating output.

### Current behavior (Verified)

The dashboard accepts the duplicated prompt without complaint. The
gitops repo only surfaces the issue on the next pull, where the file
silently grows 2-5x.

### Risk

Silent prompt corruption. Hard to diagnose from runtime symptoms alone.
Affects gitops-and-dashboard-concurrent customers most acutely.

### Current mitigation

After any customer-side prompt edit, run `pull -- <env>` and inspect
prompt sizes. A sudden 2-5x size jump is almost always a paste-on-top
duplication or an intentional rewrite that needs review.

### Possible fix

1. **Engine-level lint.** `npm run validate -- <env>` heuristics:
   - Same opening header (`You are the ...` or any `# H1`) appearing twice
     in one prompt
   - Two `CONTINUITY ON ENTRY` blocks
   - Same line repeated 3+ times consecutively
   - Tool references in the prompt that aren't in `model.toolIds` or
     `tools:append`
2. **Vapi dashboard fix.** Diff/preview view in the dashboard prompt
   editor that highlights apparent duplicate blocks before save.

### Status

**Open.** Targeted by **Stack D** (heuristic lint; engine intervention
is partial — duplicated prompts can also be authored deliberately).

---

## 9. Provider-specific voice fields nest differently — schema mismatch only surfaces at push time

**Discovered:** a customer fork's log (2026-04-19)

### Problem

Vapi's voice config schema is **provider-specific**. For 11labs,
`voice.speed` is the correct path. For Cartesia, speed lives at
`voice.generationConfig.speed`. Same field name, different nesting. The
gitops engine has no schema awareness — it accepts whatever you write,
posts to Vapi, and only the API rejection at push time tells you the
field is in the wrong place.

### Current behavior (Verified)

Observed: `voice.speed` on a Cartesia voice → `400: property speed
should not exist`. `voice.enableSsmlParsing: true` on Cartesia → same
400. The error is informative but doesn't say where the field _should_
exist or whether it exists at all for that provider.

### Risk

Push fails after the change is fully prepped. Easy to misread "rejected"
as "tool unavailable" rather than "wrong path." Provider switches break
silently in the inverse direction.

### Current mitigation

After any voice-related edit, push to a non-prod environment first if
available, OR consult `docs/learnings/voice-providers.md` (added in
**Stack A**) for the per-provider field layout.

### Possible fix

1. **Engine-level validator.** `npm run validate -- <env>` rejects:
   - Cartesia: `voice.speed`, `voice.enableSsmlParsing`,
     `voice.stability`, `voice.similarityBoost` at top level (point at
     `generationConfig.*` instead).
   - 11labs: `voice.generationConfig.*` (point at top level).
2. **Vapi side: clearer error message.** API responds with `property
   speed should not exist at this path; for cartesia use
   voice.generationConfig.speed`.

### Status

**Open.** Targeted by **Stack D** validator + the per-provider
cheat-sheet in `docs/learnings/voice-providers.md` (Stack A).

---

## 10. Targeted assistant pushes can auto-create duplicate tool dependencies

**[RESOLVED 2026-05-06] (#23)** — `ensureToolExists` /
`ensureStructuredOutputExists` now run a name-based dedup check (state-side
via `extractBaseSlug` + dashboard-side via lazy `/tool` list) between the
exact-key short-circuit and the create path. Adoption re-keys state to the
canonical UUID, drops stale duplicate state keys (orphan-deletion guard),
and routes through `applyTool` for the standard PATCH + drift-check flow.

**Discovered:** a customer fork's log (2026-04-29)

### Problem

Repeated targeted pushes of one assistant can auto-apply local tool
dependencies and mint new duplicate tool resources instead of reusing
the already-created dependency. Repeatedly pushing one assistant
file created multiple `end-call-*` tools while refreshing only the
assistant voice config.

### Current behavior (Partially mitigated)

`src/push.ts:697-723` (`ensureToolExists()`) skips when the tool's
`toolId` is already a UUID, already exists as an exact key in
`state.tools`, or was auto-applied earlier in the same process. But the
state can lose the stable local key for a tool across bootstrap /
name-mismatch refreshes; the resolver then treats the same local
dependency as missing and creates a new dashboard tool.

### Risk

Dashboard clutter and state churn. The wrong dependency can become live —
the assistant may point at the newest duplicate while older ones remain
in state, making cleanup risky.

### Current mitigation

Before re-pushing an assistant with local tool dependencies, inspect
`.vapi-state.<env>.json` for duplicate aliases and run
`npm run cleanup -- <org>` as a dry-run.

### Possible fix

1. **Resolve dependencies by stable identity before create.**
   `ensureToolExists()` should detect when a local tool payload already
   corresponds to an existing dashboard resource under a renamed /
   state-only key and re-key state instead of creating.
2. **Duplicate-name guard for auto-applied dependencies.** Before
   `applyTool()` creates from dependency resolution, query existing
   remote tools by name / function signature and warn or reuse if
   equivalent exists.
3. **Dry-run output for targeted pushes** (Stack C).

### Status

**Resolved 2026-05-06 (#23).** Name-based dedup check (state-side +
dashboard-side) added between the exact-key short-circuit and the create
path. Adoption re-keys state to the canonical UUID, removes stale duplicate
state keys (touched-marked so `mergeScoped` flushes the deletion), and
routes through `applyTool` so a PATCH + drift check fires with the local
payload (no fake `lastPushedHash` recorded). Dashboard-side dedup honors
dry-run by skipping the API call. Prior partial mitigation
(`ensureToolExists` exact-key check) remains as the fast path; the new
dedup is the second layer for the bootstrap-renamed case.

---

## 11. Bidirectional SO ↔ assistant attachment has no validation

**Discovered:** a customer fork's log (2026-04-28)

### Problem

A structured output's `assistant_ids:` list and each assistant's
`structuredOutputIds:` list are independent declarations of the same
edge. A one-sided edit looks fine locally but produces inconsistent
dashboard state depending on which side `push` reconciles from. Lockstep
rules become memory-only conventions, not engine-enforced invariants.

### Current behavior (Verified)

The push pipeline's `updateStructuredOutputAssistantRefs()`
(`src/push.ts:574-606`) and `updateToolAssistantRefs()` independently
PATCH each side based on whichever local file was authored — never
cross-checking that both sides agree.

### Risk

Inconsistent dashboard state. Hard to audit visually because you have to
grep both files to detect drift.

### Current mitigation

Manual: grep both files when editing one side. Easy to miss.

### Possible fix

`npm run validate -- <env>`:
- For every SO file's `assistant_ids:`, check the named assistant's
  `structuredOutputIds:` lists this SO. If not, flag.
- For every assistant's `structuredOutputIds:`, check the named SO's
  `assistant_ids:` lists this assistant. If not, flag.
- Optional `--fix` to auto-mirror.

### Status

**Open.** Targeted by **Stack D**.

---

## 12. State file accumulates UUIDs without source files (silent drift)

**Discovered:** a customer fork's log (2026-04-28)

### Problem

The state file claims live resources whose specs aren't in the repo. New
engineers cloning the repo see state references to phantom resources.
Lockstep guarantees ("source matches dashboard") quietly break.

### Current behavior (Partial)

`src/push.ts:167-231` (`getInvalidStateMappings()`) detects
`missing_remote` and `name_mismatch` cases at push time and triggers a
bootstrap pull, but it doesn't catch "state has UUID, no local source
file." The pull side handles deleted-local-file as an intentional
delete tracked in state (`src/pull.ts:776-790`), which is the inverse
direction — that case is by design.

### Risk

Silent gitops drift. Phantom resources accumulate across sessions.

### Current mitigation

Periodic `npm run cleanup -- <org>` to surface orphans on the dashboard
side. No equivalent for state-side orphans.

### Possible fix

At start of `push` and end of `pull`, run a reconciliation pass:
- For every UUID in state, check that a matching source file exists at
  the expected path. If not, warn:
  `state has UUID for X but no source file at <path> — either run pull
  or remove from state`.
- For every source file, check the state has a UUID entry. If not,
  warn: `source file Y exists but state has no UUID — will create new
  on push`.

Make these warnings non-blocking but very visible.

### Status

**Partial.** `getInvalidStateMappings()` covers two of the three cases;
state-orphans-without-source remain.

---

## 13. `.agent/` and `.claude/handoffs/` are not gitignored

**[RESOLVED 2026-04-30] (Stack A)**

**Discovered:** a customer fork's log (2026-04-28)

### Problem

`.agent/` and `.claude/handoffs/` showed up in `git status` from session
start. The repo's `.gitignore` did not cover handoff-scratch directories
written by Claude Code's SessionStart hook and the new-thread skill.

### Risk

`git add -A` (or `gt modify -cam`, which uses it internally) silently
sweeps these dirs into commits. Handoff files contain conversation
snapshots, sometimes including draft messages with PII or in-progress
decisions.

### Resolution

`.gitignore` extended with `.agent/`, `.agent/handoffs/`,
`.claude/handoffs/` (the existing `.claude/` line covered the latter
already, but one fork's log explicitly called out `.agent/` which was
uncovered). Removed the legacy `requested improvements.md` line — that
was a per-engineer convention superseded by adopting upstream
`improvements.md`.

---

## 14. Multi-file push works but is undocumented

**[RESOLVED 2026-04-30] (Stack A)**

**Discovered:** a customer fork's log (2026-04-28)

### Problem

`AGENTS.md` documented `npm run push -- <org> <single-path>` for scoped
pushes. Multi-file (`<path1> <path2>`) worked but was undiscoverable —
engineers fell back to "push the whole org" (wider blast radius) or
sequential single-file pushes (multiple state file rewrites = more diff
noise).

### Resolution

`AGENTS.md` Quick Reference table + Available Commands block now
document multi-file push. Verified intentional in `src/config.ts:104-184`
(file-path arg detection accumulates into `filePaths[]`).

---

## 15. Scoped push still rewrites the entire state file

**Discovered:** a customer fork's log (2026-04-28)

### Problem

A surgical push of just two files rewrote the entire
`.vapi-state.<env>.json`, sweeping in pre-existing drift from earlier
pushes. The resulting commit-able state file diff was much larger than
the actual push scope warranted.

### Current behavior (Verified)

`src/push.ts:1278-1280` calls `saveState(state)` with the full state
object after every push, regardless of which paths were targeted.

### Risk

Even a focused push produces a noisy state diff that may include
unintended pre-existing dashboard drift. Reviewers can't tell "what did
this push do" from the state file diff alone.

### Possible fix

When push is scoped, only update state entries for resources actually
touched. Track touched IDs during apply; at end-of-push, merge
(load existing state → replace only touched keys → save). Needs #4 to
distinguish "stale" from "just-not-touched."

### Status

**Open.** Targeted by **Stack J**; depends on **Stack F**.

---

## 16. No CLI runner for simulation suites (despite engine tracking them)

**Discovered:** a customer fork's log (2026-04-28)

### Problem

The engine fully tracks simulation suites in state (and AGENTS.md
describes `simulations/suites/` as a first-class resource type), but
there is no `npm run` command to actually *execute* a suite. `npm run
eval` runs the legacy `/evals` endpoint, not the unified simulation
runner (`POST /eval/simulation/run`). The engine drops you at the API
doorstep when you actually want to run it.

### Current behavior (Verified)

`package.json` has `eval` (legacy) but no `sim`. `src/push.ts`'s
`applySimulationSuite()` (line 491) creates and updates suites but the
engine has no run path.

### Risk

Asymmetric tooling — engineers will go straight to the dashboard UI to
trigger runs (losing reproducibility) or write per-customer shell
wrappers. The naming overlap (`npm run eval` vs `simulations/`)
actively misleads.

### Possible fix

Add `npm run sim`:
```
npm run sim -- <org> --suite <name> --target <assistant-or-squad>
npm run sim -- <org> --simulations <n1>,<n2> --target <assistant>
npm run sim -- <org> --suite <name> --watch
```
Reuse `src/eval.ts`'s local-name → UUID resolver and
`src/api.ts:vapiRequest`. Print pass/fail summary on completion.

Renaming `npm run eval` to disambiguate is a separate, backwards-
incompatible follow-up.

### Status

**Open.** Targeted by **Stack E**.

---

## 17. State file key-order churn produces noisy diffs

**Discovered:** a customer fork's log (2026-04-28)

### Problem

After pushes, the diff of `.vapi-state.<env>.json` includes reorderings
of the section objects. Same keys, same UUIDs — just emitted in a
different insertion order. About half the diff is pure reordering.

### Current behavior (Verified)

`src/state.ts:55-64` (`saveState()`) calls `JSON.stringify(state, null,
2)` with no key sorter. JS `JSON.stringify` preserves insertion order;
maps merged from multiple sources (push, pull, bootstrap) end up with
unpredictable orders.

### Risk

Noisy state-file diffs hide the actually meaningful entries (new UUIDs,
removed entries) under a wall of reorderings. Reviewers rubber-stamp
state file changes because they're hard to read.

### Possible fix

Add `sortedKeysReplacer` to `JSON.stringify` so object keys serialize
alphabetically. Preserve the atomic write pattern in
`src/state.ts:60-62`.

**One-time noise:** the first push after this lands produces a
state-file diff of pure reordering across every customer. Worth calling
out in the PR description.

### Status

**Open.** Targeted by **Stack B**.

---

## 18. Structured-output evaluation `name` capped at 40 chars with no client-side validation

**Discovered:** a customer fork's log (2026-04-29)

### Problem

Structured-output `evaluations[].structuredOutput.name` is capped at 40
characters server-side. The engine accepts a 51-char name, posts it,
and only fails when the API returns 400 mid-push.

### Current behavior (Verified)

Push partway through a multi-resource apply. By the time the scenario
errored, both assistants and one new personality had already been
applied AND the state file had been written with the new personality
UUID. The push left the dashboard in an intermediate state.

### Risk

Failure happens partway through a multi-resource push. Recovery is
non-obvious. Engineers naturally write self-describing names that
exceed the cap.

### Possible fix

Client-side validator (`npm run validate`) that walks every assistant
`name` and every `evaluations[].structuredOutput.name` in scenarios.
Fail fast (with the offending field path printed) before any API call.
Same validator can apply the cap to other known-finite fields (e.g.
assistant `name` capped at 40 too).

### Status

**Open.** Targeted by **Stack D**.

---

## 19. No engine warning when `maxTokens` is too low for a tool-using assistant

**Discovered:** a customer fork's log (2026-04-29)

### Problem

Any engineer can write `maxTokens: 1` (or 10, or 25) into an assistant
`.md`. The engine syncs it to the dashboard with no warning. The first
symptom on a real call is a malformed tool-call payload — opaque to
debug. Risk window is widest when an engineer is *trying to suppress
speech* on a silent classifier.

### Current behavior

**Verified in engine:** the push pipeline passes `maxTokens` through
unchanged. **Needs platform validation:** the exact OpenAI / provider
behavior at low `maxTokens` boundary is provider-specific; the customer
log cites OpenAI streaming behavior at `maxTokens: 1` that returns
`finish_reason: 'length'` mid-JSON for tool calls.

### Possible fix

At validate / push time, for any assistant with non-empty
`model.toolIds`, compute a soft floor:
`floor ≈ 25 + sum(len(JSON.stringify(tool.function.parameters)) for tool in tools)`.
If `model.maxTokens < floor`, warn (non-blocking).

### Status

**Open.** Targeted by **Stack D**.

---

## 20. Prompt vocabulary leaks into TTS

**Discovered:** a customer fork's log (2026-04-29)

### Problem

A prompt section heading or example word that names a tool argument can
become a TTS contaminant. Customer log: a `# Reasoning Channel
Discipline` section with `Reason.` examples caused the model to open
turns with `"Reason."` as a TTS preface. Squad regressed 7/18 → 4/18.

### Current behavior (Verified)

The engine treats prompts as opaque text. No surface to detect this
class of regression at push time.

### Risk

Prompt-authoring footguns ship clean through the engine. Discovered
days later via sim regressions; attribution to the prompt's literal
word choice is non-obvious.

### Possible fix

Heuristic only — a real fix requires linguistic modeling out of scope
for an engine intervention:

1. If a prompt body contains a structured concept word (`Reason`,
   `Reasoning`, `Channel`, `Discipline`, `Argument`, etc., capitalized)
   AND the assistant has a tool whose parameter has the same name, warn
   at validate time.
2. Templating convention `<<arg:reason>>` is overkill but worth thinking
   about.

The full fix lives in `docs/learnings/assistants.md` as a known
regression shape.

### Status

**Open.** Targeted by **Stack D** as a heuristic; entry stays open to
flag that the heuristic is partial.

---

## 21. `.vapi-ignore` was pull-only — push and orphan-detect ignored the list

**[RESOLVED 2026-05-11] (#TBD)**

**Discovered:** during the symmetric-ignore plan review — a `--force` push
in a fresh customer org would happily DELETE a dashboard assistant that the
repo had explicitly opted out of managing via `.vapi-ignore`, just because
the local file was absent. Data-safety incident waiting to happen.

### Problem

`.vapi-ignore` (gitignore-flavored opt-out list at
`resources/<org>/.vapi-ignore`) was honored on `pull` only. `push` and
`apply` loaded all on-disk resources unconditionally, validated them, and
sent them. Orphan-detect computed "in state but not in local files" without
consulting the ignore list, so a state-mapped resource whose local file had
been removed would be queued for DELETE under `--force` — even when its id
was explicitly listed in `.vapi-ignore`.

### Current behavior (Verified)

- `src/resources.ts` `loadResources()` accepts `{ ignorePatterns }`; matched
  ids emit `🚫 <id> (matched .vapi-ignore: <pattern>)` and are filtered out
  before duplicate detection or parsing.
- `src/push.ts` reads `const ignorePatterns = FORCE_DELETE ? [] : loadIgnorePatterns()`
  and passes it into every `loadResources` call. `--force` bypasses the
  load-filter for deliberate overrides.
- `src/delete.ts` `findOrphanedResources()` accepts an `ignoredIds: Set<string>`;
  matched ids are excluded from the orphan list. `deleteOrphanedResources`
  computes the matched set per type and emits
  `🚫 <type>/<id> retained (matched .vapi-ignore — orphan-protected)` so the
  retention is visible. Orphan-protect ALWAYS honors the list — `--force`
  does not bypass it.
- `src/validate.ts` `validateNoIgnoredReferences()` walks each loaded
  resource's referenced ids and emits an `error`-severity finding for any
  ref pointing at an ignored id. `--strict` push aborts before any API call.

### Risk

Silent dashboard deletion of a resource the repo had explicitly declined to
manage. Hardest possible class of mistake to recover from in production.

### Resolution

Symmetric load-filter + orphan-protect + reference validator, with `--force`
bypassing the load-filter but never bypassing orphan-protect. Test coverage
in `tests/vapi-ignore-push.test.ts` (T1–T5 spawn-fixture integration tests +
in-process unit tests for each helper).

### Status

RESOLVED 2026-05-11 (#TBD — PR number updates when opened).

---

## 22. Dashboard rename of a tracked resource recreated the local file (duplicate per UUID)

**[RESOLVED 2026-06-03] (#TBD)**

**Discovered:** during a test-org pull after renaming an assistant in the
dashboard ("call-transfer-test" → "call-transfer-test-1"). Pull created a
second file `call-transfer-test-1-c95f4c6b.md` next to the existing
`call-transfer-test-c95f4c6b.md` — two files for one UUID.

### Problem

The engine treated the local filename slug as if it had to track the
dashboard `name`. Renaming a resource on the dashboard caused pull to mint a
new name-derived slug and write a duplicate file, orphaning the original.

### Current behavior (was)

`pullResourceType` (`src/pull.ts`) looked up the tracked resourceId by UUID,
then discarded it via `resourceIdMatchesName` whenever the dashboard `name`
no longer matched the slug — falling through to `generateResourceId` and
producing a `<name>-<uuid8>` duplicate. The push side mirrored the same
assumption: `getInvalidStateMappings` (`src/push.ts`) flagged the rename as
`name_mismatch` and forced a bootstrap that re-keyed state to the
name-derived slug, so the next push created a duplicate on the dashboard too.

### Risk

Silent duplication: two local files per UUID on pull, and (via apply) a
duplicate dashboard resource on the subsequent push. Confusing state, lost
edits, orphan cleanup required.

### Resolution

The filename slug is now a stable local handle, fully decoupled from the
dashboard `name`. On pull, an already-tracked UUID keeps its existing
resourceId verbatim — a rename only updates file content, never the filename
(holds under `--force` too). On push, `name_mismatch` was removed from
`getInvalidStateMappings`; only `missing_remote` (genuinely stale state) now
triggers a bootstrap. New slugs are still minted only when the UUID is
unknown to state (genuinely new resource or cross-env adoption — the
same-name-twin adoption guard in `findExistingResourceId` is unchanged).
Regression coverage: `tests/pull-rename-preserves-filename.test.ts`.

### Status

RESOLVED 2026-06-03 (#TBD — PR number updates when opened).

---

## 23. Phantom `both-diverged`: canonicalization trapped in pull.ts + a gate that blocked when local and dashboard already agreed

**[RESOLVED 2026-06-03] (#TBD)**

**Discovered:** a scoped `npm run push` of an unedited assistant blocked with
`❌ drift detected ... [both-diverged]` and "Applied 0 resource(s)", even
though the local file matched the dashboard. A first fix looked like it
worked — but it was only ever verified with `--dry-run`, which **skips the
drift check entirely**, so the real push path was never exercised. The block
came back on the first real push.

### Problem (two layers)

**Layer 1 — canonicalization was trapped in `pull.ts` (architectural smell).**
`canonicalizeForHash` (the single basis pull writes `lastPulledHash` in:
resourceId refs, credential names, prompt-in-body, `_platformDefault` marker)
lived in `pull.ts`. Because `pull.ts` imports `drift.ts`, `drift.ts` could not
import it back (cycle) — so it grew a **divergent duplicate**
(`stripServerFields` / `SERVER_FIELDS`, byte-identical to pull's
`cleanResource` / `EXCLUDED_FIELDS`) plus a dead `hashPlatformResource`. The
first fix bridged the gap with an injected `hashPlatformPayload` callback +
manual hash plumbing at the push call site — a patch around the module
placement, not the root cause.

**Layer 2 — the real phantom (the bug the patch never reached).** Even with
matching bases, an untouched resource blocked because the **gate** treated a
stale baseline as a conflict. A diagnostic on the live resource:

```
hashLocalResource (local file)      : 54734d2b…
platformHash (canonicalized remote) : 54734d2b…   ← byte-identical
state lastPulledHash                : 3a83baba…   ← stale (older basis)
```

Local and dashboard **agreed perfectly** — nothing to reconcile. But
`classifyDrift` returns `both-diverged` whenever both live sides differ from
the baseline (a deliberate, test-pinned *descriptive* contract), and
`checkDriftForUpdate` only short-circuited on `platformHash === lastPulledHash`.
So a stale baseline (every resource in a freshly-upgraded customer repo, whose
`lastPulledHash` was written in an older hash basis) manufactured a conflict
where none existed.

### Risk

Push/apply unusable for normal resources without `--overwrite` — the exact
escape hatch that silently clobbers concurrent dashboard edits. The phantom
drift trained operators to reach for the dangerous flag on every push.

### Resolution

1. **Extracted `src/canonical.ts`** (dependency-light: credentials + types).
   It holds `VapiResource`, `EXCLUDED_FIELDS`, `cleanResource`,
   `buildReverseMap`, `resolveReferencesToResourceIds`, and
   `canonicalizeForHash`. `pull.ts`, `push.ts`, `audit.ts`, AND `drift.ts` now
   import the ONE definition. Deleted drift's duplicate field-strip and the
   dead `hashPlatformResource`. `checkDriftForUpdate` computes platform + local
   hashes itself (no injected callback, no hash plumbing at the call site).
2. **Fixed the gate, not the classifier.** `checkDriftForUpdate` now returns
   `match` (no-op, never blocks) when `localHash === platformHash`, regardless
   of the baseline. `classifyDrift` keeps its descriptive `both-diverged`
   contract (it still signals the stale pointer) — policy lives in the gate.

Regression coverage: `tests/push-stale-baseline-noop.test.ts` (e2e — stale
baseline + local==dashboard → push applies, no block) and `tests/drift.test.ts`
(canonicalization resolves tool UUID→slug so a clean resource matches baseline).

### Lesson

`--dry-run` is NOT a verification of the drift path — it skips it. Verify
push-gate changes with a real (idempotent) push or the e2e harness.

### Status

RESOLVED 2026-06-03 (#TBD — PR number updates when opened).

---

## 24. Bare `push` is too easy to use as the deploy path

**Problem.** PR #41 review: operators shouldn't have to memorize
"`validate` && `apply` && avoid `push`". Raw `push` skips apply's
validate-then-pull safety yet reads like the natural deploy verb, so it keeps
getting used as one.

**Current behavior.** `npm run push -- <org>` (`src/push.ts`) runs the raw
push directly. Apply now embeds validation (`src/apply.ts` runs
`validate-cmd` before its pull stage) and defaults conflict handling to the
per-resource prompt, but bare push remains a single flag-less command.

**Risk.** Lower than when the review was written — push now has the
per-resource drift gate (`src/push.ts`, `checkDriftForUpdate` +
`promptDriftResolution`), so out-of-band dashboard edits prompt or block
instead of being clobbered. Remaining gap: push skips schema validation and
the pull/merge pass, so it can still 400 mid-run or PATCH from a stale local
view (one-sided, detectable, but avoidable).

**Current mitigation.** Docs hierarchy (`AGENTS.md` "Choosing a sync
command"), the orphan-YAML gate, and the drift gate/prompt.

**Possible fix.** Reviewer's suggested shape: make raw local→dashboard push
explicit/advanced via `npm run push -- <org> --direct`; bare `push` either
delegates to safe apply or prints guidance telling the operator to use
`apply` unless `--direct` is intended. Backwards-incompatible for automation
that calls bare `push` — needs a deprecation window.

**Status.** Open (mitigated 2026-06-04 by the per-resource drift gate and
apply's built-in validate).

---

## 25. Interactive flows lack automated coverage

**Problem.** PR #41 review: the interactive picker
(`src/interactive.ts` — Back/Cancel/empty-selection states) and the
local-wins-apply-stays-clean invariant have no automated tests, and these are
exactly the paths that regress while unit tests for path parsing still pass.

**Current behavior.** No tests cover: (a) the picker's step machine
(org → scope → pick → confirm → execute, including Back/Cancel/empty), (b)
the push conflict prompt's three choices, (c) the regression "apply the same
resource twice → second run is clean, not `both-diverged`" (root cause fixed
by response-hash baselines in `src/push.ts` `writeBaselineFromResponse` and
the `classifyDrift` live-agreement invariant in `src/drift.ts`, but
unguarded by tests).

**Risk.** Silent regressions in the most operator-visible surfaces; the
existing suite also predates the hash-store refactor and will fail until
reconciled.

**Current mitigation.** Manual run-throughs per stage (see
`docs/superpowers/specs/2026-06-03-state-hash-store-design.md`).

**Possible fix.** The planned test-update iteration for the hash-store
refactor must include, by name: picker smoke test (Back/Cancel/empty),
conflict-prompt choice handling (mock TTY + select), and the
double-apply-stays-clean regression (`localHash=B, platformHash=B,
baseline=A → clean` plus baseline refresh after push).

**Status.** Open — scheduled as part of the test-update iteration that
reconciles the suite with the slim-state/hash-store engine.

---

## 26. Rollback is snapshot replay, not one-click transactional rollback

**Discovered:** source review of `src/snapshot.ts` and `src/rollback-cmd.ts`,
2026-06-02; re-verified during the 2026-06-15 conflict cleanup.

### Problem

`npm run rollback -- <org> --to <timestamp>` restores the platform payloads
captured before PATCH updates. That is useful, but it is not a full
transactional undo for everything a push/apply might have changed.

### Current behavior (Verified)

- `src/snapshot.ts` writes `.vapi-state.<org>.snapshots/<timestamp>/...`
  entries with the outgoing local payload and the current platform payload.
- `src/push.ts` writes those snapshots before PATCHing existing resources and
  reuses the drift-detection GET when available.
- `src/rollback-cmd.ts` loads a timestamp and PATCHes each saved `platform`
  payload back to the current UUID from `.vapi-state.<org>.json`.
- Creates have no prior platform payload to replay. Deletes/orphan cleanup are
  not recreated. Rollback also depends on the current state file still mapping
  the same resource id to the same UUID.

### Risk

An operator can reasonably read "rollback" as "undo this whole deploy." Today
it means "restore pre-push bodies for resources that were updated by PATCH and
still have compatible state mappings." New resources may remain live, deleted
resources may stay deleted, and renamed/re-keyed state can make snapshot entries
skip.

### Current mitigation

Use rollback as a PATCH-update safety net, then audit and re-sync:

```bash
npm run audit -- <org>
npm run pull -- <org> --bootstrap
```

For deploys that create/delete resources, pair rollback with manual cleanup or a
follow-up `apply` from a known-good git revision.

### Possible fix

Add a per-run rollback manifest that records every mutation, not just PATCH
payloads:

- PATCH: current behavior, replay prior platform payload.
- POST: record created UUID and optionally DELETE it during rollback.
- DELETE: snapshot full pre-delete payload and optionally recreate it when the
  API supports recreating that resource type.
- State: snapshot relevant `.vapi-state.<org>.json` entries so rollback can
  restore state mappings after platform replay.

Expose an explicit dry-run / confirm flow, for example:

```bash
npm run rollback -- <org> --to <timestamp> --plan
npm run rollback -- <org> --to <timestamp> --confirm <org>
```

### Status

**Open.** Current rollback is valuable snapshot replay; it should not be treated
as a transactional deploy rollback until create/delete/state coverage exists.

---

## 27. List endpoints were read one unpaginated page at a time

**[RESOLVED 2026-08-01]**

**Discovered:** while reviewing force-pull reconciliation. Any feature that reads
"absent from the listing" as "deleted" would have been wrong for every resource
past the first hundred.

### Problem

`fetchAllResources` issued exactly one GET per resource type with no `limit` and
no cursor. Vapi list endpoints cap a response at 100 items, so for any org with
more than 100 resources of a type the engine silently operated on a truncated
inventory.

### Current behavior (Verified)

Every consumer that decides *what exists* from a listing was affected:
`push.ts:452-506` flags a tracked resource absent from the listing as
`missing_remote` and drops its state mapping, `delete.ts` treats listing absence
as an orphan, `audit` reports on the same data, and `pullCredentials` builds the
credential reverse-map from it — a truncated credential list leaves raw UUIDs in
YAML the reverse-map was supposed to resolve.

Confirmed against the live API (2026-08-01): all nine list endpoints accept
`?limit=` and `?createdAtLe=`, and `createdAtLe` genuinely filters.

### Risk

Silent and size-dependent: correct for small orgs, wrong for large ones, with no
output distinguishing the two.

### Current mitigation

None before the fix. Operators on large fleets had to know not to trust
orphan-detection output.

### Possible fix

Implemented as `fetchPagedList` in `src/pull.ts`: page backwards through
`createdAt` (the only cursor these endpoints offer) until a short page proves the
end, dedupe by id, and return a `complete` verdict alongside the resources.
`fetchAllResources` and `fetchCredentials` are wrappers, so pull, push, delete,
and audit all get the completed pages.

Two details are load-bearing, both covered by `tests/list-pagination.test.ts`:

- The **first** request carries `?limit` too. Without it, completeness was decided
  by comparing a response capped at the API's *default* page size against
  `LIST_PAGE_SIZE` — correct only while those two numbers happen to be equal. Had
  the API default ever dropped below `LIST_PAGE_SIZE`, a capped response would
  have read as complete.
- The cursor is `createdAtLe`, not `createdAtLt`. An exclusive cursor drops every
  item sharing the boundary timestamp with the previous page's oldest, and
  bulk-created fleets do collide; inclusive re-reads the boundary item, which the
  id map dedupes.

### Status

**RESOLVED 2026-08-01** for the listings themselves. Open remainder: `push`,
`delete`, and `audit` consume the paged resources but not the `complete` verdict,
so they still report confidently on a partial view. `cleanup.ts` has its own local
`vapiGet` and stays unpaginated (`src/cleanup.ts:193`); it fails safe, since a
truncated listing finds *fewer* dashboard orphans to delete.

## 28. Handoff/transfer tools 400 on a first push into an empty org

**[RESOLVED 2026-08-01]**

**Discovered:** on a customer repo. `PATCH /tool/d787c351… → 400 Assistant with
ID "clinical-stage-1-a4598432" not found`, aborting the whole push.

### Problem

Tools are applied before assistants, because assistants reference tools. A
handoff/transfer tool references an *assistant*, which inverts the dependency for
that subset — a genuine cycle. The update path sent the unresolved assistant slug
to the API, which rejected it.

### Current behavior (Verified)

The engine already resolves the cycle in two passes. `applyTool`
(`src/push.ts`) strips unresolved assistant destinations from the **create**
payload, and `updateToolAssistantRefs` PATCHes the real destinations once every
assistant exists. The **update** payload had no equivalent: it was
`removeExcludedKeys(payload, "tools")` with the raw slug still in
`destinations[].assistantId`. Any tool that already existed on the platform while
its referenced assistant was not yet in state produced a 400, and because
`applyTool` rethrows, the push aborted before the linking pass ran.

Reproduces whenever a tool exists remotely and its assistant does not exist
locally in state — a first push into an empty org, a re-pointed handoff, or a
`--type tools` push.

### Risk

A first push into a fresh org fails partway with an error that names an assistant
rather than the tool, so the cause reads as an assistant problem. Resources
applied before the failing tool stay applied, so the org is left half-configured.

### Current mitigation

Push assistants first (`npm run push -- <org> --type assistants`), then push
everything.

### Possible fix

Implemented: `omitUnresolvedDestinations` drops the whole `destinations` key from
the update payload when any entry is unresolved, letting the existing linking pass
set the real value.

Omitting the key matters more than filtering the array. Vapi PATCH replaces the
keys it receives, so sending a filtered array would wipe destinations that are
live on the dashboard whenever the referenced assistant is merely untracked
locally. An absent key is left alone. Covered by
`tests/tool-assistant-cycle.test.ts`.

### Status

**RESOLVED 2026-08-01.**

---

## 29. Structured-output assistant-link update/linking sent filtered `assistantIds` arrays — silent unlink of live-but-untracked assistants

**[RESOLVED 2026-08-03] (#51)**

**Discovered:** during the same audit that produced #30 — the tool-destination
linking pass and the structured-output linking pass share the exact same
circular-dependency shape, but the structured-output side had a materially
worse version of the gap: `assistantIds` is a flat array with no per-entry
"leave this one alone" marker, so the pre-fix code had no way to skip just the
unresolved entry.

### Problem

`applyStructuredOutput`'s update path and `updateStructuredOutputAssistantRefs`'s
linking pass both resolved `assistant_ids` with `resolveAssistantIds`
(`src/resolver.ts:103-110`), which silently drops any entry that fails to
resolve, then PATCHed the resulting array onto `assistantIds` regardless of
whether it was shorter than what was authored. Vapi PATCH replaces the key it
receives rather than merging, so a filtered array didn't just fail to add the
unresolved assistant — on a resource that already existed, it removed that
assistant's link on the dashboard if one was already there, with no warning
that anything had changed.

### Current behavior (Verified)

- `omitUnresolvedAssistantIds` (`src/push.ts:759-773`) compares the resolved
  `assistantIds` length against `countAuthoredAssistantRefs`
  (`src/push.ts:745-750`, counts non-empty authored `assistant_ids` entries)
  and omits the `assistantIds` key from the update payload entirely when the
  resolved array is shorter. Wired into `applyStructuredOutput` at
  `src/push.ts:795-798`.
- `updateStructuredOutputAssistantRefs` (`src/push.ts:1038-1095`) applies the
  same length check at `src/push.ts:1068-1083`: when `resolveAssistantIds`
  returns fewer entries than the cleaned, non-empty authored refs, it skips
  the PATCH for that structured output and logs a warning naming the
  unresolved reference(s), via `assistantRefIsTracked` (`src/push.ts:1031-1036`):

  ```
  ⚠️  Structured output "<so-id>" still references unresolved assistant(s): <ref>. Leaving this structured output's assistant links untouched on the platform — they will link on a future push once those assistants exist.
  ```

- Unlike tool destinations, an **untracked raw UUID counts as unresolved**
  here: `resolveAssistantId` (`src/resolver.ts:79-101`) warns and returns
  `null` for an untracked UUID rather than passing it through. There is no
  later pass that repairs a structured output's assistant links the way the
  tool-linking pass repairs destinations, so the stricter rule is
  intentional. Covered by `tests/so-assistant-omit.test.ts`.

### Risk

Silent — no error, no push-time signal. A structured output's live
`assistant_ids` could shrink on any push where one authored reference was
untracked, whether that reference was a typo, an assistant not yet pulled
locally, or one that was deleted from the repo. The only symptom is a KPI or
eval that quietly stops running against calls it used to cover.

### Current mitigation

Prior to the fix: audit each structured output's live `assistant_ids` against
the dashboard after any push where an assistant reference changed, and keep
`assistant_ids` and state in lockstep (see #11).

### Possible fix

Implemented: the omit-on-update / skip-and-warn-on-link guards above.

### Status

**RESOLVED 2026-08-03 (#51).**

---

## 30. Tool-destination linking pass could still PATCH a raw assistant slug when the assistant was genuinely absent

**[RESOLVED 2026-08-03] (#51)**

**Discovered:** while auditing #28's fix — that entry closed the gap in the
tool's own create/update PATCH, but the separate linking pass
(`updateToolAssistantRefs`), which runs after every assistant in the push has
been applied, had the identical gap for the same reason.

### Problem

`updateToolAssistantRefs` (`src/push.ts:973-1021`) resolves a tool's
`destinations` again once all assistants in the push have been applied, then
PATCHed `{ destinations: resolved.destinations }` unconditionally. If a
destination's `assistantId` is genuinely absent — not in state and not in the
local repo, as opposed to merely not-yet-applied earlier in the same push —
`resolveReferences` leaves the raw slug in place (`src/resolver.ts:244-256`:
`if (resolvedId) { destination.assistantId = resolvedId }`, no `else`). The
linking pass sent that raw slug straight to the API.

### Current behavior (Verified)

`unresolvedDestinationSlugs` (`src/push.ts:695-714`) scans
`resolved.destinations` for any `assistantId` that still isn't a UUID after
resolution, and `updateToolAssistantRefs` (`src/push.ts:1004-1010`) skips that
tool's PATCH entirely when any are found, logging:

```
⚠️  Tool "<tool-id>" still references unresolved assistant destination(s): <slug>. Leaving this tool's destinations untouched on the platform — they will link on a future push once those assistants exist.
```

A destination that resolves to an untracked-but-valid UUID still flows
through unchanged (untracked UUIDs may legitimately exist on the platform;
only a still-a-slug value counts as unresolved — see #29 for why structured
outputs made the opposite call). Covered by
`tests/tool-assistant-cycle.test.ts`.

### Risk

`PATCH /tool/{uuid}` returned `400 Assistant with ID "<slug>" not found`, and
because the linking pass runs as the last stage of `push`, the failure landed
after every other resource in the push had already applied — the error named
an assistant, not the tool, making the actual cause non-obvious.

### Current mitigation

Prior to the fix: push assistants first
(`npm run push -- <org> --type assistants`) so no destination is ever
genuinely unresolved by the time the linking pass runs.

### Possible fix

Implemented: the skip-and-warn guard above. No further action needed — the
destinations link automatically once the referenced assistant is added to
the repo and a subsequent push runs.

### Status

**RESOLVED 2026-08-03 (#51).**

---

## 31. Unresolved references are handled three different ways depending on the field, and `validate.ts` has no dangling-reference check

**[Mitigated 2026-10-03] (#77)**: validate, apply and CI block it; plain `push` only warns, and the three runtime behaviours remain.

**Discovered:** while fixing #29 and #30 — those two entries close the
loudest and quietest failure modes for their specific fields, but the
underlying question ("what happens when a reference resolves to nothing")
still has a different answer per field, and nothing validates references
before push time.

### Problem

Whether an unresolved reference is dropped, deferred, or 400s depends
entirely on which field it's in. There's no single engine-wide rule, and
`validate.ts` never checks that a referenced id resolves to anything before
push.

### Current behavior (Verified)

Three distinct behaviors exist today, none of them a validation error:

- **Silently filtered (array shrinks, no warning about the shrink itself):**
  `model.toolIds` / root `toolIds` (`resolveToolIds`, `src/resolver.ts:46-50`),
  `artifactPlan.structuredOutputIds` (`resolveStructuredOutputIds`,
  `src/resolver.ts:52-77`), and structured-output `assistant_ids` →
  `assistantIds` (`resolveAssistantIds`, `src/resolver.ts:103-110`) at the
  point of first resolution in `resolveReferences`
  (`src/resolver.ts:184-219`). Each resolver logs a per-item `⚠️` warning but
  still returns a shorter array; callers other than the two guarded in
  #29/#30 (e.g. `applyAssistant`'s `model.toolIds` /
  `artifactPlan.structuredOutputIds`) send that shorter array straight
  through with no further check.
- **Left raw → mid-push 400:** `hooks[].do[].toolId`
  (`src/resolver.ts:227-241`), squad `members[].assistantId` /
  `assistantDestinations[].assistantId` (`src/resolver.ts:258-282`),
  `personalityId` (`src/resolver.ts:284-290`), and `scenarioId`
  (`src/resolver.ts:292-298`) all follow the pattern
  `if (resolvedId) { field = resolvedId }` with no `else` — an unresolved
  reference keeps its original slug and is sent to the API as-is, which 400s
  on whichever endpoint receives it.
- **Deferred to a linking pass:** tool `destinations[].assistantId` and
  structured-output `assistant_ids`, per #29 and #30.

`validate.ts` has no check that a referenced id resolves to something. Its
existing reference-shaped checks stop short of it: `checkLockstep`'s forward
pass explicitly steps around a missing reference —
`if (!assistant) continue; // missing-reference is a different class`
(`src/validate.ts:120`) — because the SO↔assistant lockstep check (#11) only
validates that both sides of an edge agree, not that either side exists.
`checkResourceRefs` (`src/validate.ts:456-483`, Check 6) already walks every
reference field via `extractReferencedIds` (`src/resolver.ts:351-457`), but
only to flag a reference matching `.vapi-ignore` — it doesn't flag a
reference that resolves to nothing at all.

### Risk

The same authoring mistake — a typo'd resource id, a reference to a file that
was deleted, a reference to a resource in the wrong org — surfaces three
different ways depending on which field it's in: a silently smaller array, a
mid-push 400 naming the wrong resource, or a skipped resource with a warning.
Fixing one field's dangling reference gives no reason to expect a different
field behaves completely differently.

### Current mitigation

Read `docs/learnings/tools.md` and `docs/learnings/structured-outputs.md` for
the two guarded fields; for everything else, treat any reference to a
resource that doesn't yet exist as unsafe to push until the referenced
resource exists in state.

### Possible fix

Extend `checkResourceRefs` (`src/validate.ts:456-483`) — it already walks
every reference field via `extractReferencedIds` for the ignored-reference
check — to also flag any id that is not a UUID, is not present in the
corresponding state section, and has no matching local resource file, as a
blocking validation finding. The ignored-reference check and a
dangling-reference check would share the same walk, just different match
conditions; it doesn't require picking one runtime behavior (filter vs.
defer vs. 400) for every field, since it stops the push before any of those
three behaviors gets a chance to run.

### Possible fix (landed)

`src/validate-refs.ts` uses `referencesCollect` (`src/resolver.ts`): the
`extractReferencedIds` walk plus scenario judges'
`evaluations[].structuredOutputId`, the same collector `reference-to-ignored`
uses. It reports an error for any
name that matches no local file and no state entry (`dangling-reference`).
Names matched by `.vapi-ignore` are left to `reference-to-ignored`, which
`npm run validate` now runs too. Alongside it: `override-tool-by-name`
(an error: push never resolves `toolIds` inside overrides),
`malformed-reference` (an error: an empty or non-name list entry, which used
to crash `validate`), `unresolved-credential` and `reference-by-uuid`
(warnings; only for a UUID this repo tracks, naming the file to use).
`validate` skips `.vapi-ignore`d files, as push does. `validate`
reads the committed state file, so the check runs offline and in CI, and
`apply` stops on it before its pull. `push` runs the same checks with its
other validators: warnings by default, blocking under `--strict`.

### Status

**Mitigated 2026-10-03 (#77).** `validate`, `apply` and the Validate
resources check stop an unresolved reference before any of that runs. Still
open:

- Plain `push` only warns (unless `--strict`), then filters, defers or sends
  raw names exactly as before.
- A reference whose file was deleted, while its state entry remains, passes
  validation. Under `push --force` the orphan pass deletes the target and its
  state entry before the apply pass, and the reference then hits the
  resolver's silent drop.
- Names push never resolves still go unchecked: `hooks[].do[].toolId` and
  `artifactPlan.structuredOutputIds` inside overrides, `model.toolRefs` at any
  depth, and `toolIds` in a squad's inline `members[].assistant`. Only
  `toolIds` inside overrides are checked.
- Annotations carry a file but no line, so GitHub shows them at the top of
  the file, and it keeps at most 10 per type per step.

---

## 32. The test suite never ran in CI, so 20 tests rotted unnoticed after the hash-store migration

**[RESOLVED 2026-09-30] (#56)**

### Problem

`npm test` was not wired into any workflow — `.github/workflows/` held only
`promotion.yml` — so nothing stopped a merge that broke tests. The
hash-store migration (#41) moved drift baselines out of the state file into
`.vapi-state-hash/<org>/<uuid>` and made the sync commands refuse legacy
state, and 20 tests failed from that merge onward without anyone noticing.

### Current behavior (Verified, before the fix)

- All 20 failures were stale tests, not engine bugs: fixtures still wrote
  `lastPulledHash` / `lastPushedHash` into state (now stripped by
  `asResourceState` / `upsertState`, or refused by the legacy-state gate),
  the `checkDriftForUpdate` tests omitted the new required `env`, and one
  test pinned `both-diverged` for the converged edge that
  `src/drift.ts:50` now deliberately classifies as `clean`.
- Three of the dead tests were the regression guards #41 itself added for
  #22 (dashboard rename keeps the local filename, same-name clobber) and #23
  (stale baseline must not block a push). They had never passed.
- `push-stale-baseline-noop` would not have exercised its case even with a
  migrated fixture: empty `credentials` makes `maybeBootstrapState`
  (`src/push.ts:509-525`) treat state as uninitialized, and the bootstrap pull
  rewrites the stale baseline before the drift check runs.
- The hash store resolves beside `src/` (`src/hash-store.ts:26-31`), not
  under a temp dir, so in-process tests that push write baselines into the
  developer's real store — `tool-assistant-cycle.test.ts` left one under
  `.vapi-state-hash/test-fixture-org/` on every run.

### Risk

Any engine regression could merge green. The rename, clobber and
phantom-drift fixes had no working coverage.

### Current mitigation

None needed once the fix below lands; CI now fails the PR.

### Possible fix (landed)

- `.github/workflows/ci.yml` runs `npm run build` and `npm test` on every PR
  and on pushes to `main`, on Node 20 and 22 (the `engines` range).
- Fixtures moved to the hash store: spawn-based tests seed
  `<tmp>/.vapi-state-hash/<env>/<uuid>` (the engine runs from the copied
  `src/`), `drift.test.ts` seeds through `writeBaseline` under a throwaway
  org slug and removes it, and `audit.ts` gained a `baselineReader` DI seam
  (`src/audit.ts:86`) beside `stateLoader` / `listLocalIds`.
- `push-stale-baseline-noop` seeds a credential so no bootstrap pull runs, and
  asserts that. Removing the agree-gate now fails it, as it does the
  converged-edge `classifyDrift` test.
- `tool-assistant-cycle.test.ts` deletes the baseline it writes.

### Status

**RESOLVED 2026-09-30.** Tests are still outside `tsconfig.json`'s `include`,
so `npm run build` never typechecks them and the compiler could not have
caught these stale fixture shapes. Including them surfaces 37 existing type
errors today; widening `include` is a separate change.

**Follow-up 2026-10-01:** `tsconfig.json` now includes `tests/`, so
`npm run build` and CI type-check the tests too. The 37 errors were all
fixture drift: state entries still carrying `lastPulledHash` /
`lastPushedHash` or bare-string values, an untyped `emptyLoaded()` fixture,
and one real gap — the `reconcile-state-key` harness never passed the
required `formatError`, so any test reaching that error path would have
thrown a `TypeError` instead of exercising it. Fixtures now use the `{ uuid }`
shape and mark "which copy won" with distinct UUIDs instead of removed hash
fields.

---

## 33. `npm run sim` reported every run as passed

**[RESOLVED 2026-10-01]**

**Discovered:** 2026-10-01, while designing simulation PR checks.

### Problem

`npm run sim` scored a run by reading `results[]` on the run and counting
`status === "pass"`. The simulation-run API has no `results` field and
item statuses are `passed` / `failed`, so every watched run summarised
as 0 pass / 0 fail and the command exited 0 — including runs whose
simulations failed.

### Current behavior (Verified, before the fix)

- `src/sim.ts` `runSimulation` computed pass/fail from `last.results`,
  which `GET /eval/simulation/run/:id` never returns; pass/fail is in
  `itemCounts` and on the run items (`GET /eval/simulation/run/:id/item`).
- `src/sim-cmd.ts` exited 1 only when `fail > 0`, which could never happen.
- Polling also stopped on statuses that don't exist (`failed`,
  `completed`), never canceled a timed-out run, and didn't print the run
  link (only the create response carries `url`).

### Risk

Anyone gating on `npm run sim` (locally or in CI) got a green result for a
failing suite.

### Current mitigation

None needed once the fix below lands.

### Possible fix (landed)

- `src/sim-result.ts` `simRunVerdict`: passed only when the run ended,
  every expected item exists, passed, and had a required evaluation that was
  actually scored; otherwise failed or incomplete with a reason.
- `src/sim.ts` reads items (paginated or bare-array, deduped by id),
  waits for late item results, prints the run link and failing judges, and
  cancels the run on `--timeout` (default 20 min) or Ctrl-C.
- `src/vapi-client.ts`: a config-free client that never retries run
  creation on a 5xx (the run may already be queued).
- Exit codes: 0 passed, 1 failed, 2 usage, 3 incomplete.

### Status

**RESOLVED 2026-10-01.**

---

## 34. No pre-merge simulation signal; simulations only tested what was deployed

**[RESOLVED 2026-10-01]**

**Discovered:** 2026-10-01, from customers hand-maintaining shell workflows for this.

### Problem

Nothing told a PR author that a change to an assistant, squad, tool or
structured output broke behaviour before it merged. `npm run sim` runs a
suite against the *deployed* target by ID, so it can only test a change
after `apply`, and it couldn't see the PR branch at all.

### Current behavior (Verified, before the fix)

- `src/sim.ts` sent `target: {assistantId | squadId}` and suite IDs: the
  platform's stored copies, never the branch's files.
- No workflow ran simulations on pull requests, and nothing posted a commit
  status or linked a run.

### Risk

Behaviour regressions merged green and reached production through
`apply` or promotion.

### Current mitigation

None needed once the fix below lands.

### Possible fix (landed)

- `npm run check` (`src/check-*.ts`) builds each `vapi-checks.yml` target and
  its tests from the branch's files and sends them inline in one run per
  target, so nothing is deployed or left behind. Tools are mocked fail-closed
  and servers dead-ended (`src/check-mocks.ts`); the verdict is the strict
  `simRunVerdict` from #33.
- `.github/workflows/vapi-checks.yml` (opt-in via `VAPI_CHECKS_ENABLED`) runs
  affected checks on each PR and posts `Vapi Simulations` commit statuses (called `Vapi Evals` until
  2026-10-13) that link
  straight to the run; forks and Dependabot get a keyless dry run.
- Docs: README "PR Checks", `docs/learnings/simulations.md` "Inline PR
  Checks".

### Status

**RESOLVED 2026-10-01.**

---

## 35. A failed promotion pushed nothing, not even state

**[RESOLVED 2026-10-01]**

**Discovered:** 2026-10-01, while planning the promotion check gate.

### Problem

When a multi-transition promotion failed partway, the workflow meant to
commit the UUID state and leave resource files alone. But the failing
transition had already rewritten tracked files in its target org, so the
commit step's `git pull --rebase` refused ("You have unstaged changes") and
the job pushed nothing: not the state, and not the files of the transitions
that had already reached the platform.

### Current behavior (Verified, before the fix)

- `.github/workflows/promotion.yml` "Commit reconciled files and UUID state"
  staged only `.vapi-state.*.json` on a non-success outcome, then ran
  `git pull --rebase origin main` with the failed transition's rewrites
  still in the working tree.
- `promotionPlanApply` writes target files before `apply.ts` runs, so any
  update to an existing target file left a tracked modification behind.
- Reproduced in a scratch repo: transitions a→b (applies) then b→c (fails
  with an existing file in c) → `error: cannot pull with rebase`, exit 128,
  origin unchanged.

### Risk

Git and the platform disagree after any partial failure: b's resources are
live but not in git, and the next promotion plans from stale files.

### Current mitigation

None needed once the fix below lands.

### Possible fix (landed)

- `src/promote-cmd.ts` truncates `tmp/promotion-applied.txt` at the start of
  each `--apply` run and, after each successful `apply.ts`, records every path
  `git status` reports under `resources/<target>/` — read from git rather
  than the plan, because apply's own pull and push can rewrite other files —
  together with its content at that moment, written to git's object store
  (`git hash-object -w`; `-` for a deleted file).
- On a non-success outcome the commit step stages the state files plus
  exactly those recorded blobs (`git update-index --cacheinfo`), commits, then
  `git reset --hard HEAD && git clean -fd -- resources` before rebasing, so the
  failed transition's rewrites can't block the push. Because it stages the
  recorded content rather than the working tree, a later failed transition
  that rewrote the same file (two pipelines promoting into one org in one
  `--all` run) can't replace what was actually applied.
- `promotionCommandRun(args, deps)` takes an injectable child runner for
  tests (`tests/promote-cmd.test.ts`). `tests/promotion-workflow-commit.test.ts`
  runs the workflow's real commit step against a bare origin, including the
  same-org case.

### Status

**RESOLVED 2026-10-01.**

---

## 36. `cleanup` deletes resources excluded by `.vapi-ignore`

**[RESOLVED 2026-10-03]**

**Discovered:** 2026-10-03, while reviewing the agent instructions for the public release.

### Problem

`.vapi-ignore` marks platform resources this repository must not manage, and
push protects them: it never deletes an ignored resource, even under
`--force`. `npm run cleanup` doesn't read `.vapi-ignore` at all, and treats
every platform resource missing from the state file as an orphan. Ignored
resources are never written to state, so they're exactly what cleanup lists,
and a destructive run deletes them.

### Current behavior (Verified)

- `src/cleanup.ts` builds its keep-set from the state file only and deletes
  every listed platform resource whose UUID isn't in it. It imports nothing
  from the ignore helpers.
- `src/pull.ts` skips ignored resources (never written, never tracked), and
  `src/delete.ts` orphan-protects them during push.

### Risk

`npm run cleanup -- <org> --force --confirm <org>` in an org shared with
another team deletes that team's assistants, tools or squads.

### Current mitigation

None needed once the fix below lands.

### Possible fix (landed)

`src/cleanup.ts` loads the org's ignore patterns and keeps every orphan that
matches one, checking the IDs pull would give the resource (its name slug,
with and without the UUID suffix). Kept resources are listed as retained.
`tests/cleanup-ignore.test.ts` runs a destructive cleanup against a stub API:
before the fix it deleted an ignored assistant and tool along with the true
orphan; after it, only the orphan.

### Status

**RESOLVED 2026-10-03.**

---

## 37. Resource validation ran only at deploy time, after merge

**[RESOLVED 2026-10-03] (#76)**

**Discovered:** 2026-10-03, while reviewing which static checks run before
the PR check's simulations.

### Problem

`npm run validate` fails on shapes the API rejects mid-push (a name over 40
characters, per-provider voice schema) and warns on silent inconsistencies
(structured-output lockstep, duplicated prompts, the `maxTokens` floor), but
nothing ran it before merge. A config that `apply` refuses could land on
`main`, and was found only when someone deployed or promoted it.

### Current behavior (Verified)

- `src/apply.ts` runs `validate` before every deploy and stops on errors.
  Promotion deploys through `apply`, so it stops too, but only after the
  change merged.
- `src/push.ts` runs the same validators but only warns unless `--strict`.
- `ci.yml` ran the build and tests only. `tests/examples.test.ts`
  validates `examples/`, not `resources/<org>/`.
- The PR check's payload build (`npm run check -- --dry-run`) covers only
  the resources its targets reach, and only in repos that turned PR checks on.

### Risk

A broken config merges green. Deploys and promotion out of `main` then stop
until a fix PR lands, or, with plain `push`, the push continues and fails
partway with an API 400.

### Current mitigation

None needed once the fix below lands.

### Possible fix (landed)

A **Validate resources** job in `.github/workflows/ci.yml` runs `validate`
for every folder under `resources/` on every pull request, reporting every
failing org rather than stopping at the first. `validate` makes no network
call, but loading the engine's config requires a key, so the step sets a
placeholder that is never sent; the job has no secrets, so it runs on forks.
No engine change. `tests/ci-validate-workflow.test.ts` runs the step itself
against fixture orgs.

### Status

**RESOLVED 2026-10-03.**

---

## 38. Promotion can't carry a simulation that uses a stock personality by UUID

**Discovered:** 2026-10-03, while testing the promotion check gate (#66).

### Problem

Every org has Vapi's stock simulation personalities, with fixed UUIDs
(`a0000000-0000-4000-8000-00000000000<n>`). A simulation can reference one by
that UUID, and `npm run check` accepts it. Promotion's dependency check
doesn't: it treats the UUID as a managed dependency that must exist as a file
in the source org.

### Current behavior (Verified)

Promoting a simulation with `personalityId: a0000000-…` fails with
"Referenced managed dependency is missing from source:
personalities/a0000000-…", and nothing is promoted.

### Risk

Teams that use stock personalities can't promote their tests, and can't gate
an org on a check whose tests use them.

### Current mitigation

Use personality files under `simulations/personalities/` in any org you
promote out of. The promotion guide says so.

### Possible fix

Treat stock personality UUIDs as present in every org in promotion's
dependency check, as `check-payload.ts` already does.

### Status

**Open.**

---

## 39. Engine state looked like temp files and sat in three places

**[RESOLVED 2026-11-17] (#97)**

**Discovered:** 2026-11-17, from a user asking which of the generated
dot-files were safe to delete.

### Problem

Everything the engine generates and tracks sat under dot-names in three
places: `.vapi-state.<org>.json`, `.vapi-state.<org>.snapshots/` and
`.vapi-state-hash/` at the repository root, and `.vapi-org.json` inside
`resources/<org>/` beside the hand-written `.vapi-ignore`. Nothing told a
person which of those files they own and which the engine owns, and the root
files read as leftovers.

### Current behavior before the fix (Verified)

- `src/config.ts` built `.vapi-state.<org>.json` at the root, and eleven
  other modules rebuilt the same path inline.
- `src/org-pin.ts` wrote `resources/<org>/.vapi-org.json`.
- `src/hash-store.ts` and `src/snapshot.ts` each built their own root folder.

### Risk

Deleting the state file is silent until the next push, which then creates
every resource again as a duplicate. Deleting the pin removes the check that
stops a key for another org.

### Current mitigation

None needed once the fix below lands.

### Possible fix (landed)

One folder, `state/<org>/`, holds the state file (`state.json`), the org pin
(`org.json`) and, under a gitignored `local/`, this machine's baselines and
snapshots. `state/README.md` says the engine writes it and what breaks when a
file goes missing. `resources/<org>/` now holds hand-written files only.
`src/state-paths.ts` is the one module that knows both layouts.

An older repository keeps working exactly as it did: an org is in one layout,
decided by where its committed state file is, and every command reads and
writes the layout it finds, on a person's machine and in CI. No command moves
committed state as a side effect. Only `npm run migrate` does, with one
rename per file, after saying what the step that commits state after a run
has to stage. It moves state when every commit step in `.github/workflows/`
is seen to stage `state/`. It moves nothing while a workflow stages
`.vapi-state.*.json` and nothing that could be `state/`, or while no commit
step can be read (a script, a commit action, no workflow, a pipeline outside
GitHub Actions), until a person says theirs stages `state/` with
`npm run migrate -- --commit-step-stages-state`.

The reader of commit steps (`src/commit-step.ts`) fails closed: a `git add`
counts only as a plain command at the repository root that names `state` or
stages everything. A CI run stops before any request when the workflow
running it is seen not to commit what it would write. The promotion workflow
stages both places. `tests/state-layout.test.ts`,
`tests/state-layout-unseen-commit.test.ts`,
`tests/state-move-second-round.test.ts` and
`tests/promotion-workflow-commit.test.ts` cover each path.

Pull had one rule that depended on where the state file sat. With no baseline
and nothing changed in git it kept a file only when the file was newer than
the state file, and in a fresh clone that is the order git wrote the files
in: every file was kept with state at the root, and every file would have
been overwritten with state in `state/`. Pull now compares against the moment
this machine's engine last saved state, kept beside the baselines, and a
clone with no such save keeps every file. The same rule is off whenever git
shows a change under `resources/<org>/`, and the engine keeps files of its own
there in the older layout. Pull leaves those out (`engineFiles` in
`src/state-paths.ts`, built from the list `migrate` moves), so a file the
engine wrote, or one `migrate` moved and git shows as deleted, is never
counted as a person's edit.

A repository with no state at all, whose commit step can't be read, gets its
first state file at the root. A step that stages only `state/` would never
commit it, and the engine can't tell, so the command prints one line: where
the file goes, why, what has to stage it, and how to start in `state/`
instead.

The engine's test suite never works in the repository it runs in. Every
module takes the engine's directory from `src/base-dir.ts`
(`tests/base-dir.test.ts` fails when one works it out for itself). Every
engine test file imports `tests/engine-sandbox.ts` first, which points the
engine at a temporary directory and makes every `node:fs` change inside the
repository throw, so the protection holds however the file is started. In
CI for the engine's own repository a test file without that import fails the
suite; on a person's machine that check is skipped, so a clone that holds a
test of its owner's behaves as it did before.
`tests/repository/suite-leaves-the-repository.test.ts` runs the engine's
whole suite inside a copy of a customer-shaped repository in each layout and
compares every file, tracked, untracked and ignored, before and after. It
and the other tests that start a test runner of their own are not part of
`npm test`, which takes about as long as it did before them: they run with
`npm run test:repository` and as a CI job in the engine's own repository.

The engine itself never asks whether a test runner is above it. A test that
doesn't import the sandbox, such as one a repository built from this one
keeps under `tests/`, is untouched: the commands it starts and the modules
it imports work in that repository, and it writes where it likes
(`tests/repository/own-tests-as-before.test.ts`).

Two limits remain. The flag is a person's word: if it is given and the commit
step does not stage `state/`, promotion runs pass while state is never
committed. And the engine reads `.github/workflows/` only: a pipeline it has
no file for is not read, which is why `migrate` always prints the two lines
first.

Two things stay where they were, on purpose. Dashboard backups
(`<name>.<timestamp>.bkp.md`) stay beside the resource they shadow: a person
opens them next to the file to merge by hand, nothing reads them back, and
they are gitignored. `tmp/promotion-applied.txt` stays in `tmp/`: it is one
run's hand-off to the workflow, and an older workflow reads it there.

### Status

**RESOLVED 2026-11-17.**

---

## 40. Nothing checked a `credentialIds` list against the keys an org has saved

**[RESOLVED 2026-11-17] (#96)**

**Discovered:** 2026-11-17, while planning one squad per site in an org that
holds an Azure OpenAI key per site.

### Problem

A `credentialIds` list is the full set of keys a call may use, and every
squad member's list is pooled into one. A provider left off the list does
not fail the call: it runs on Vapi's own key. The engine could not tell a
complete list from one that hides the org's own voice, transcriber or
storage key.

### Current behavior (Verified)

- The state file records `name → uuid` for a credential and nothing else,
  so the engine did not know which provider a saved key is for.
- `validate` only checked that each name on a list exists in the state file.
- Promotion dropped a `credentialIds` entry whose binding policy is `omit`
  without saying so.
- Two credentials with no name and the same provider get the same slug on
  pull, and the second silently replaces the first in the state file.

### Risk

An org that must run only on its own keys sends audio or prompts to Vapi's
provider accounts when one entry is missed in one squad file, with nothing
in the push output or the call to show it.

### Current mitigation

None before this change, other than reading every list by hand.

### Possible fix

Record each credential's provider on pull, report a list that leaves out a
key the org has saved for something the call uses, and let an org mark
itself customer-keys-only so the report is an error there.

### Status

**RESOLVED 2026-11-17.** Pull writes
`state/<org>/credential-providers.json`
(`resources/<org>/.vapi-credential-providers.json` while the org's state is
in the older layout) and warns when two
credentials collide on one name. `validate` has the
`credential-pin-hides-key` rule, an error in an org whose
`.vapi-policy.yml` sets `customerKeysOnly: true`. The promotion plan warns
when `omit` drops a `credentialIds` entry. See
[Credential pins](docs/guides/credential-pins.md).

Still open: the slug collision itself is only warned about, and the check
does not know which models or regions a key covers.

---

## 41. Shared prompt text and config had no home, and pull would erase any include marker

### Problem

Assistants in one org, and the same assistant across orgs, repeat the same
paragraphs (safety wording, tone) and the same settings (voice, transcriber).
There was no way to keep one copy. YAML anchors only reach inside one file and
are expanded by the next pull; merge keys (`<<`) are not processed at all and
are sent to the API as a field; Liquid `{% include %}` renders as nothing on a
call.

### Current behavior (Verified)

Before blocks: a marker of any kind in a resource file was sent to Vapi as
literal text. Had the loader expanded it, `pull` would still have destroyed
it: pull rewrites a file from the platform copy not only when the dashboard
is ahead but whenever the two sides agree (the `clean` case falls through to
the write), and under `--force` and `--resolve=theirs`. Promotion compares
file text, so a change to a shared file would never have reached the next org.

### Risk

Safety wording drifts between copies. With a naive include, the first pull
after a push silently turns every marker back into a copy.

### Current mitigation

None needed; fixed.

### Possible fix (landed)

Blocks (`src/blocks.ts`, `docs/guides/blocks.md`): `@include <name>` in system
prompts and `$include` in mappings, looked up in `resources/<org>/templates/`
then `templates/`, expanded in the loader. Pull never writes a file that uses
blocks and saves the dashboard version beside it instead. Push records the
block content each resource went up with in
`state/<org>/blocks.json` (`resources/<org>/.vapi-blocks.json` while the
org's state is in the older layout); `npm run sync-blocks` and the promotion
plan (`sync` entries) read it to find resources a block edit has not reached.

### Status

**[RESOLVED 2026-11-16] (#94)**

---

## 42. An org with no credentials is re-bootstrapped on every push, which disables the drift check

### Problem

The push drift check refuses to overwrite a resource that was edited in the
dashboard since the last pull. In an org that has no credentials stored in
Vapi, it never refuses.

### Original behavior (Verified)

`maybeBootstrapState` in `src/push.ts` treats a state file with an empty
`credentials` section as uninitialized and runs a bootstrap pull before
applying. A bootstrap pull writes every resource's baseline as the hash of
the platform's current content. The drift check then compares the platform
with a baseline taken a moment earlier, finds them equal, and pushes. Seen
in `tests/blocks-sync.test.ts`: with the stub's `/credential` route removed,
the dashboard-edited assistant is PATCHed with no drift message; with one
credential present it is refused.

### Risk

A dashboard edit in such an org is overwritten silently by `push`, `apply`
and `sync-blocks --apply`, with no prompt in a terminal and no block in CI.
An org that uses only Vapi-provided models, voices and numbers can have no
credentials.

### Current mitigation

Automatic push bootstrap now keeps existing baselines for assistants, tools
and squads (#47). Other resource types still have the original behavior.

### Possible fix

Decide "uninitialized" from the resource sections alone (and from a marker
that a pull has completed), not from the credentials section being empty; or
have a bootstrap pull leave existing baselines alone.

### Status

**Partially mitigated.**

---

## 43. Missing practice variables reached live prompts literally

Shared assistants can run in many practice squads, each supplying practice
details through variableValues. A missing value stayed as `{{name}}` on a call.
`variable-undefined` now checks each squad member's expanded prompts and attached
tools against squad/member values, Vapi built-ins and runtime assignments. It
warns by default and blocks with `--strict`. Standalone assistants remain
unchecked because their values may arrive when a call is created.

### Status

**Implemented.** Covered by `tests/validate-variables.test.ts`.

---

## 44. Liquid transfer destination numbers passed offline validation

### Problem

The API rejects Liquid in transfer number destinations: the default E.164
validator rejects it, and disabling that check still requires alphanumeric
characters with an optional leading plus. Runtime template support does not
make these tool payloads API-valid. A push could therefore fail partway through.

### Current behavior and mitigation

`transfer-number-liquid` reports an error before deployment for standalone and
inline transfer tools, including member/squad appended tools. Use literal
per-practice numbers in inline squad overrides; see `examples/nhs-shared-squads`.

### Status

**Implemented.** Covered by `tests/validate-transfer-numbers.test.ts`.

---

## 45. PR checks couldn't run recording replays or report their results

### Problem

Checks send every scenario inline, and `POST /eval/simulation/run` rejects an
inline `transcriptReplay` by design (a replay must pass the scenario-save
checks, and an answer key sent in a run request is never stored). The verdict
read only `results.evaluations`, so a passing replay was "incomplete" and a
failing one, or a run failing only on a latency budget, showed no detail.

### Current behavior and mitigation

The platform now accepts an inline `transcriptReplay`, with save's checks,
so a check sends a replay scenario inline from the branch like any other.
The build refuses a replay over chat, against a squad, or with `hooks` or
`latencyExpectations`, as the platform does. The verdict reads
`results.transcriptEvaluation` and `results.latencyEvaluations`.

Before inline replays shipped, a check ran the saved copy by UUID and
compared it with the branch's file first, so a PR that edited a replay was
never what ran.

### Risk

A run org outside the replay rollout, or one where the inline-replay change
hasn't deployed, gets a 400 for the whole run.

### Status

**Implemented.** Covered by `tests/sim-result.test.ts`,
`tests/check-payload.test.ts` and `tests/check-run.test.ts`.

---

## 46. Every check run showed as "API run" in the dashboard

### Problem

The run API has no run-level name. The dashboard's runs table names a run
from its entries only when every entry shares one name.

### Current behavior and mitigation

A check's optional `label` (plus `VAPI_CHECK_LABEL_CONTEXT`, `PR #<n>` in CI)
is written on every simulation entry. The report then names items by scenario
and personality.

### Possible fix

A run-level `name` on `POST /eval/simulation/run`. `runLabelBuild` in
`src/check-payload.ts` is the one place to switch over.

### Status

**Implemented** with entry names; a run-level name needs a platform change.

---

## 47. Version pointers looked like resource config edits

An assistant, tool or squad's top-level `latestVersion` could land in a pulled
file, so publishing or rolling back to identical settings could report false
drift or block a legitimate local edit. Normal sync now strips that field
from config and write requests. An old drift baseline can identify an unchanged
side only when its full hash can be reproduced; otherwise differing configs
still go through conflict resolution. Automatic push bootstrap preserves these
existing baselines, closing that path to the overwrite risk in #42 for these
three types.

**Implemented.** Covered by local API stubs in `tests/latest-version.test.ts`.

---

## Out of scope (intentionally not improvements)

- **State file is identity-only and not git-ignored.** It's intentionally
  committed so all collaborators share the same local→UUID mapping.
  The proposal in #4 is *additive* — keep identity mappings, add
  content hashes.
- **`push -- <env>` does not require an interactive confirmation prompt.**
  That's a UX choice — adding a prompt would break automation. The right
  place to add friction is `--dry-run` (#5).
- **No environment-cross-pollination guard.** `push -- <env>` only
  touches `resources/<env>/` — this is correct and documented in
  `AGENTS.md`. Don't conflate that with drift detection.
- **Renaming `npm run eval` to disambiguate from `npm run sim`.**
  Backwards-incompatible script change; raise as a separate issue.

## Implicit name-based takeover during pull/bootstrap recovery

**Problem:** A matching name is not authorization to overwrite an org resource.
**Current behavior:** Pull generates UUID-suffixed IDs for unknown remote UUIDs;
pull and push no longer collapse these mappings onto local name matches.
The new-file gate reports same-name candidates without linking them.
**Risk:** Names are not globally unique; adoption needs an explicit UUID when ambiguous.
**Current mitigation:** Stop at the new-file gate, review each orphan and the
dry-run Name collisions list (state plus read-only dashboard GETs). Apply dry-run
skips pull to preserve local files/state while previewing the push.
**Possible fix:** Require explicit adoption for all name-based takeover paths.
**Status:** Pull/recanonicalization paths fixed. Dependency reuse now requires
pushed/adopted provenance; `--adopt <id>[=<uuid>]` explicitly claims remote UUIDs.
Dry-run reports planned POST collisions, including dependencies; failed inventory
lookups are reported as incomplete checks instead of falsely reporting none.

Alias cleanup now checks canonical file content against the UUID-keyed baseline,
removes unchanged copies, and requires approval for edited/unbaselined copies.
Link preflight groups all stop reasons with per-file commands (exit 1); `--json`
emits the machine-readable report. Apply runs this read-only check before pull.
