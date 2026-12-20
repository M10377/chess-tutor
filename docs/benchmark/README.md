# Competitive benchmark and roadmap (started 2026-11-14)

Research and planning for Chess Tutor. No app code was changed for this work.

Read in this order:

1. `REPORT.md`: executive summary, benchmark matrix, opportunity ranking.
2. `baseline.md`: what the app does today, the learner journey, target player.
3. `inventory.md`: every capability, leader, our status and disposition.
4. `tests.md`: fixtures, metrics, scoring anchors, results for us and competitors, manual checks.
5. `deep-dives.md`: step-by-step benchmark experiences and our proposed versions, including the three AI-tutor paths.
6. `roadmap.md`: near-term / next / later initiatives with acceptance criteria, and the tutor decision.
7. `first-slice.md`: the first shippable improvement as ordered tickets and the tests to rerun.
8. `evidence.md`: dated sources, access limits, open questions.

## Reproduce

```sh
npm ci
# the first slice's eval: fixtures re-verified with Stockfish 19 (offline), the in-app coach on all 32 tasks at every
# depth, and the in-app key-moment/coach/handoff path on G1; exits non-zero on any failure, writes nothing, ~1-3 min
npm run eval:tutor
# verify all fixtures with Stockfish 19 (+ lichess tablebase when online), ~2 min
node --experimental-strip-types --import ./docs/benchmark/tools/ts-resolve.mjs docs/benchmark/tools/verify-fixtures.mjs --depth 20
# rebuild the 32 tutor tasks from the fixtures, ~1.5 min
node --experimental-strip-types --import ./docs/benchmark/tools/ts-resolve.mjs docs/benchmark/tools/build-tutor-tasks.mjs
# Path 1 (no model) tutor on all tasks
node docs/benchmark/tools/rule-tutor.mjs --depth normal
# Path 2 (local model via Ollama on localhost:11434)
node docs/benchmark/tools/local-llm-eval.mjs --model qwen3:4b --depth normal
```

## Resume notes for a fresh session

- Status, 2026-11-14: baseline, inventory, competitor research, fixtures, Path 1 tutor results, roadmap and first slice are done. Path 2 (local model): qwen3:4b measured on Micah's M4 (too slow, spoils hints); the reruns with reasoning off and with gemma3:4b were started but not reported before the Mac went offline. Ollama, qwen3:4b, qwen3:8b and gemma3:4b are installed on the Mac; the bench copy is `~/Developer/chess-tutor-bench`. To finish: run `node docs/benchmark/tools/local-llm-eval.mjs --model gemma3:4b --depth normal` and `--model qwen3:4b --depth normal --no-think` there, then update `deep-dives.md` § 3.6.
- Micah's tutor rules (2026-11-14): first usable version costs $0; no paid API or hosted backend in the first release; Micah controls explanation depth and hint spoilers; always offer a Claude/ChatGPT handoff; a useful explanation must exist with no model at all.
- The next step after this research is `first-slice.md`, implemented in a separate pass.
- Status, 2026-12-20: the first slice (`first-slice.md`, T-1 to T-8) is implemented and merged, one pull request per unit: #11 (headless browser tests), #12 T-1 labels, #13 T-2 MultiPV, #14 and #15 T-3 coach library, #16 T-4 key moments, #17 and #18 T-5 retry, #19 T-6 explanation card and settings, #20 T-7 handoff, then T-8 (eval command and `results/after-first-slice.md`). Waiting for Micah: the retry flow on his phone; both handoff links on Mac and phone; how the new screens look in light and dark mode; the 4-week learning outcome; and the judgement calls below.
- Decisions taken where `first-slice.md` contradicts itself (found by running the fixtures; each is in the code and its tests):
  - A. Allowed mate = Blunder only when the mover's winning chances before the move were at least 15% (`HOPELESS_WIN`, the app's existing "already hopeless" cut-off). Without it, G2's 15...Nxd7 (already +11.8 for White) would change label, which T-1's acceptance forbids.
  - B. Inaccuracies can be key moments, ranked after every mistake, miss and blunder, because T-4's acceptance names 4...g6 (an inaccuracy, 14 win-% lost) as G1's second key moment.
  - C. The main review pass is unchanged (MultiPV 1); the three-line searches run in the background after the review is shown, automatically only before mistakes, misses and blunders, on demand for the rest. One MultiPV-3 search costs about 4 times a normal one, so doing them in the main pass would break T-2's under-30% time limit.
  - D. Miss: the mover had a forced mate, or a win-% gain of at least 30 handed over by the opponent's previous move, and played a move that lost the mate or kept less than half of the gain, while losing less than 20 win-% against the position before the chance (so a plain blunder stays a blunder).
