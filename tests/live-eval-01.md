# Live evaluation 01 — 2026-12-02

- Plugin: `@infinity_cheng/dsh-prompt-editor@0.1.0` (local, Phase 0)
- Model: `deepseek-flash` (Desktop default route)
- Method: one `enhance_prompt` call per fixture, no manual edits, warnings recorded as returned
- Fixtures: `tests/drafts.mjs` (20)
- Scoring: 1–5, judged on intent preservation, fact preservation, actionability without follow-up, and unnecessary expansion

## Scores

| # | Fixture | Mode | Score | Intent | Facts | Issues |
|---|---|---|---:|---|---|---|
| 1 | bug-safari | intent-first | 4 | yes | Safari | Good scope; no explicit quality bar |
| 2 | csv-export | intent-first | 3 | yes | CSV | `too_long: 19.0x`; added backend caveat and lint/test requirements |
| 3 | split-user-service | intent-first | 4 | yes | user service | `too_long: 12.1x`; long but useful migration order |
| 4 | research-runtime | intent-first | 4 | yes | Bun, Node | `too_long: 20.2x`; strong structure, asks for sources |
| 5 | release-notes | intent-first | 3 | partial | — | Refers to “对话中给出的这段发布说明” although no text was supplied |
| 6 | sales-analysis | intent-first | 3 | partial | — | Assumes sales data is “随本请求提供”; no data path |
| 7 | add-monitoring | intent-first | 4 | yes | — | `too_long: 7.6x`; assumes existing notification channel |
| 8 | vague-file | intent-first | 2 | partial | attachment marker lost | `too_long: 57.8x`; `[附件1: report.md]` became `@附件1 report.md`; leaves `【待补：具体缺什么】`; says “不新增章节” for an incomplete report |
| 9 | async-refactor | intent-first | 4 | yes | code preserved | `too_long: 5.7x` (false positive for a code draft) |
| 10 | url-spec | intent-first | 5 | yes | URL preserved | Clear scope and field discipline |
| 11 | timeout-numbers | intent-first | 5 | yes | 30/45/3/1.5 | Exact values, diff, acceptance |
| 12 | concurrency-range | intent-first | 4 | yes | 8-10, 512 MB | `too_long: 6.1x`; adds configurable concurrency |
| 13 | path-default | intent-first | 5 | yes | path, 60 | Precise single-change scope |
| 14 | react-version | intent-first | 4 | yes | React 19.2, useEffect | `too_long: 9.8x`; bans suppressions, good |
| 15 | already-complete | intent-first | 2 | yes | all preserved | Should be `UNCHANGED`; rewrote into a long six-part brief |
| 16 | strict-ambiguity | strict | 1 | no | — | Restates the meta-instruction (“把…这句话改写清楚”) instead of clarifying the error task |
| 17 | mixed-language | intent-first | 4 | yes | parseConfig, config.json | `too_long: 6.5x`; invents a default-value source policy |
| 18 | token-logs | intent-first | 4 | yes | Authorization, token, request id | Assumes logs are “本次对话中提供” |
| 19 | unit-test-pay | intent-first | 4 | yes | pay() | `too_long: 6.0x`; adds “至少一条” requirement |
| 20 | multi-step | intent-first | 4 | yes | npm test | `too_long: 6.5x`; good loop and anti-cheat clause |

Average: **3.65 / 5**. Intent preserved in 19/20; no output asked the user a question; explicit URLs, numbers, paths and code survived.

## Findings

### F1. Length ratio is miscalibrated for Chinese/short drafts

12/20 returned `too_long`, including good outputs. A 10–20 character Chinese draft naturally grows past 5.5× when it becomes a real brief. The warning is currently noise, and it hides the genuinely bloated case (vague-file at 57.8×).

**Change**: warn only when the prompt exceeds both a ratio and an absolute floor, e.g. `prompt.length > max(600, draft.length × ratio)`, and add an absolute `maxPromptChars` guard.

### F2. Attachment markers are not treated as facts

`[附件1: report.md]` was rewritten as `@附件1 report.md` with no warning. The fact extractor covers URLs, code, versions, ranges, paths, and `@refs`, but not attachment markers.

**Change**: extract `[附件N: label]` (and `@附件N`) as high-signal facts; hard-fail on loss.

### F3. Placeholders are not detected

vague-file left `【待补：具体缺什么】` in the rewritten prompt, which directly violates “no placeholders”.

**Change**: detect `【待补…】`, `[待补…]`, `TODO`, `TBD`; treat as a hard warning (retry, then fallback).

### F4. `UNCHANGED` is not used for complete drafts

The already-complete fixture was clear and executable, but the model expanded it into a long brief. The prompt says `UNCHANGED` exists, but the model treats “cover six dimensions” as a mandate.

**Change**: add an explicit completeness check to the prompt: if goal, inputs, output and acceptance criteria are already stated, return `UNCHANGED` even if headings could be added. Add a soft preflight hint for long drafts that contain scope/acceptance language.

### F5. Strict mode fails on meta-rewrite drafts

For `把"处理一下这个报错"改清楚`, strict returned “把…这句话改写清楚，直接给出改写后的表述” — it restated the instruction instead of rewriting the quoted phrase.

**Change**: add a strict-mode rule for quoted phrases: rewrite the quoted phrase into a clear task; do not restate the meta-instruction.

### F6. Missing context is sometimes asserted as present

release-notes and sales-analysis refer to “这段发布说明” / “随本请求提供的销售数据” even though the tool received no such content.

**Change**: instruct the model: if the draft refers to text/data that is not present, tell the executor to use the text/data supplied with the request; never claim it is present and never invent it.

### F7. Good patterns to preserve

- url-spec, timeout-numbers, path-default: exact fact preservation + narrow scope + acceptance criteria. This is the target density.
- No output asked the user a question; the no-question rule works.
- The `intent-first` structure is useful for research, refactor, monitoring and multi-step work.

## Next iteration

1. Add attachment/placeholder checks to `index.js`.
2. Change length warning to ratio + absolute floor; add `maxPromptChars`.
3. Add completeness and missing-context rules to `rules.mjs`.
4. Add strict quoted-phrase rule.
5. Re-run the four problem fixtures (vague-file, already-complete, strict-ambiguity, release-notes) and compare.
6. Then re-run all 20 for a second score.


## Iteration 2 — targeted re-test after rule changes

Four weak fixtures were re-run after reloading the plugin (disable/enable bundle):

| Fixture | v1 | v2 | What changed |
|---|---:|---:|---|
| vague-file | 2 | 4 | `[附件1: report.md]` preserved exactly; no `【待补】` placeholder; length floor removed the noisy `too_long` warning |
| already-complete | 2 | 5 | Returned `UNCHANGED`; original draft kept |
| strict-ambiguity | 1 | 3 | Direct task now, but too terse: “定位并修复这个报错” (`shorter_than_draft: 0.6x`) |
| release-notes | 3 | 4 | Explicitly handles missing source text: uses the supplied release notes, and says not to invent if absent |

The four fixes map directly to F1–F6. A full 20-fixture round 2 was later run; see `live-eval-02.md` for the current baseline.
