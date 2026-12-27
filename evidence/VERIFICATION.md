# Verification

Verified the merged scorer through the public `scoring/index.mjs` exports with an offline `node:test` integration suite.

Commands run:

- `curl -sS 'https://api.imd.fun/goals/bffc04cf-138a-44e2-ab73-6717e771c061/board?batch=e05-ladder-trunk'` — confirmed the ladder and docs targets had landed before verification.
- `node --test test/integration/e2e.test.mjs` — passed, 7 tests, 0 failures.
- `node --test` — passed, 83 tests, 0 failures.

The integration coverage checks calm-mode order independence, idle time, undo/redo, cue opt-in, unscored modes, Bound factors (ranked, unranked, and unknown), Shatter clock boundaries, pause, relaxed/off pace, duplicate delivery, snapshot restore, all 43 ladder IDs, relative/node-only scoring imports, and the offline demo's syntax. No test uses network or dependencies.

Not verifiable offline: live-board hooks and integration with the hosted game, human feel or the empirical quality of the ladder, and actual audio playback. The suite validates cue descriptors only; it does not play audio.

No out-of-scope defect was observed. No todo tests were needed.
