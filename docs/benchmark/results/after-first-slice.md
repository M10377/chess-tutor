# Benchmark rerun after the first slice ("Learn from your key moments")

Measured 2026-12-20 on Micah's Mac (Apple M4, macOS, Node v26.10.0), app code at main `0d4c653` (T-1 to T-7, pull requests #11 to #20). The measurement tools come from ticket T-8 (`npm run eval:tutor`, `e2e/first-why.spec.ts`), which change no app code. Other jobs were running on the Mac at the same time (load average about 15), so the times below are on a busy machine.

The table is the one in `first-slice.md` ("Benchmark tests to rerun after release") with a measured column. "Not measured, needs Micah" means nobody has measured it; no number is given for it.

| Test | Before (2026-11-14) | Target | Measured (2026-12-20) | How |
|---|---|---|---|---|
| G1 label on 5...Bxd1 | Mistake | Blunder | **Blunder** (best dxe5) | `npm run eval:tutor`: `PASS G1 5...Bxd1 is a blunder with best dxe5: 5...Bxd1:blunder(best dxe5)` (app review code on Stockfish 19 depth-16 evals). The browser test `e2e/review.spec.ts` sees '5... Bxd1: Blunder' on the page. |
| G1/G2 label agreement | 12/13 on G1 | 13/13 | **G1 13/13; G2 29/33** | `npm run eval:tutor -- --agreement`: the app's labels (depth 16) against the same review code on depth-20 evals, which includes the allowed-mate rule. G2 differs on 4 moves, none of them a mistake, miss or blunder: 1.e4 best vs good, 9...b5 inaccuracy vs good, 10...cxb5 good vs inaccuracy, 12...Rd8 good vs best (printed in the order: app vs depth 20). G2 had no measured agreement before. |
| Time from "Analyze" to first in-app "why" for G1 | none (no in-app why) | <= 5 s on Micah's M4 (analysis 1.2 s + render) | **2.45 s** median of 5 (2.22, 2.22, 2.45, 2.47, 2.56 s); analysis alone median 2.37 s | `MEASURE_FIRST_WHY=1 npx playwright test e2e/first-why.spec.ts`: **headless Chromium 153 (Playwright 1.63.0)** on the Mac at 1280x800, fresh context per run, timed from the click on "Analyze with Stockfish" to the explanation card for 5...Bxd1, through the shortest default path (top key-moment card, then "Show answer"; the clicks are made as soon as each control is ready). Not Safari, and not on the phone. |
| Clicks from analysis to retrying the top mistake | n/a | 1 | **1** | One click on the first key-moment card opens the retry for 5...Bxd1 ('You played Bxd1 here. Find something better.'): `e2e/first-why.spec.ts`, `e2e/retry.spec.ts`. |
| Hint level-1 spoiler rate (9 hint tasks) | 100% (only tutor prompt contains the answer) | 0% | **0%** (0 of 9) | `npm run eval:tutor`: `PASS level-1 hints have spoiler 'none': 9/9` (in-app coach, `src/lib/coach`, checked by `coach/check.ts`, the port of `tutor-score.mjs`). |
| Unsupported moves in in-app explanations (32 tasks) | n/a | 0 | **0 at each depth**: short 32/32, normal 32/32, deep 32/32 tasks clean | `npm run eval:tutor`: `PASS short/normal/deep: no unsupported moves`. Explanation tasks are checked on the explanation at that depth, hint tasks on all three hints. |
| T1-T6 scores (0-3) | 0, 0, 1, n/a, 0, 1 | T1 3, T2 2, T3 2, T4 2, T5 2, T6 2 | **2, 2, 2, 2, 2, 2**: the build agent's own single rating, see below | Anchors in `tests.md`, applied to what the app does today. Not a second rater, and not Micah's rating. |
| Teaching quality median, 32 tasks (my 0-3 rating) | n/a in app | >= 2 | **No new rating.** The in-app texts are byte-identical to the prototype texts rated on 2026-11-14 (median 2, mean 2.31, single rater) | `npm run eval:tutor`: `PASS short/normal/deep: in-app texts equal the prototype texts in results/rule-tutor-<depth>.json: 32/32`. The ratings are the `teachingScore` fields in `rule-tutor-normal.json`. |
| Mobile: complete a retry with hints on a 390 px screen | n/a | pass (Playwright + Micah on phone) | **Playwright: pass.** Micah on phone: **not measured, needs Micah** | `npm run test:e2e`, `e2e/retry.spec.ts` at 390x844: 'replaying the game move shows the refutation, hint 1 gives nothing away, then dxe5 solves it' passed (with 18 other tests; 19 passed, 5 skipped measurement runs), headless Chromium, no horizontal overflow. |
| Retry flow on Micah's phone | n/a | pass | **Not measured, needs Micah** | Open the public page on the phone, analyse a game, retry a key moment with hints. |
| Both handoff links ("Ask Claude", "Ask ChatGPT") open with the text filled in, on Mac and phone | n/a | pass (manual, T-7) | **Not measured, needs Micah** | The tests stub `window.open`; nothing has opened claude.ai or chatgpt.com. |
| Learning outcome (observational, small n) | n/a | after 4 weeks, first-try solve rate on due own-game puzzles and blunders per game, compared with the 4 weeks before; reported with n, no causal claim | **Not measured, needs Micah** (needs 4 weeks of use) | |

## T1-T6 scores (the build agent's own single rating)

Scored on what the app itself does now, with the anchors in `tests.md`. The fixture positions T1-T6 cannot be opened in the app (it only reviews the player's own games), so each score is for the same kind of task on a key moment of the player's own game, and the coach's text for the fixture is from `npm run eval:tutor`.

| Test | Score | Reason |
|---|---|---|
| T1 hint without the move | 2 | Graduated, spoiler-free hints (0 of 9 level-1 spoilers) and a drill line, but only on key moments of your own games; the T1 position itself cannot be loaded. |
| T2 plausible flawed move | 2 | In a retry any move you play is judged, and a wrong one gets the engine's refutation line; a move in a position outside your games still needs X1. |
| T3 several sound moves | 2 | Key positions get three engine lines and a move close to the best is accepted, but the card explains one main line rather than comparing the options. |
| T4 illegal move, false premise | 2 | The board only allows legal moves, and the coach's T4 text says the move is illegal and material is level (normal and deep); there is no way to type a false premise in the app. |
| T5 follow-up after the board changes | 2 | Each new try gets a fresh refutation, and the handoff carries the current FEN, lines and refutation; the follow-up conversation itself happens in Claude/ChatGPT and was not observed. |
| T6 same idea for two levels | 2 | The level follows the PGN rating and the T6 texts mention the draw without overclaiming at normal and deep; at short depth the draw warning is dropped, and the level cannot be set by hand. |

## Reproduce

```sh
npm ci
npm run eval:tutor                       # offline, about 1-3 min; exits non-zero if any check fails
npm run eval:tutor -- --agreement        # adds the depth-20 label agreement lines, about 1 min more
MEASURE_FIRST_WHY=1 npx playwright test e2e/first-why.spec.ts   # 5 timed runs, headless Chromium
npm run test:e2e                         # all browser tests, headless; the 5 timed runs are skipped
```

`npm run eval:tutor` writes no file. Its run on 2026-12-20 printed `all checks passed: 24 passed, 0 failed`.
