# Batch player reports

Select **Batch report** and choose or drop 2–50 `.brep` files. Analysis starts immediately. Each file is parsed in a worker, sequentially; only compact summaries remain in the batch, not 50 full input timelines. Cancel stops the worker. Files are never uploaded.

## Finding the player

Each identity can appear at most once per eligible game. The player with the highest occurrence count is selected automatically if that count is at least two and is unique. The player does not have to be present in every selected game; the report shows the actual matched and unmatched counts. If all identifiable players appear only once, the app reports no recurring player. If multiple players tie at the highest count (for example a set against one opponent), it asks which player to report on. It never breaks ties arbitrarily.

Matching prefers the recorded player UID, then connect code. A missing UID can bridge through a connect code if that code has only one known UID owner in the batch. A missing ID/code can bridge through a normalized display name only if one strong identity owns that name. Conflicting known accounts with the same name never merge. Ambiguous aliases are not guessed. If only names exist, matching uses Unicode-normalized, whitespace-normalized, case-insensitive display names with a visible warning: different people sharing a name cannot be distinguished. Generic fallback labels such as a port's `Player 1` are not identities.

UID-based matching follows the same player through name changes and controller-port changes. A replay with the same identity on multiple ports is ambiguous and contributes no observation for that player. Player identity is based on recorded metadata, not cryptographic proof of the recording's authenticity.

## Eligible files and duplicate recordings

- The same match UID counts once, including recordings made by different players. If several recordings share it, the most complete recording is preferred, then the longest playable interval. Equal-quality ties keep the first selected recording.
- Without a nonzero match UID, identical file content is detected using SHA-256. Renaming a copy does not make it a new game.
- Invalid/unsupported files are skipped with a file-specific reason. Zero-duration games are excluded.
- Partial recordings are excluded by default. **Include partial recordings** reprocesses the selection and explicitly labels their intervals in the report.
- Unmatched games do not contribute inputs or duration to the selected player's averages. File notes explain exclusions.

At least two unique, playable, eligible matches with an unambiguous player identity are needed for a report. All existing per-file parser/controller/version limits still apply.

## Weighted metrics

```text
overall APM = sum(selected player's inputs) × 3,600 / sum(matched playable frames)
digital APM = sum(selected player's digital inputs) × 3,600 / sum(matched playable frames)
```

For example, 120 APM over one minute and 60 APM over three minutes yield **75 APM overall**, not the simple mean of 90. Character rows use the same duration weighting, grouped by recorded game label and character label. Unrounded values remain in exports.

The report also shows total inputs, total playable duration, input-category shares and digital button counts, median/range of individual-match APM, and per-game details. Median match APM is deliberately unweighted and labeled separately. The best 30-second rate is the highest complete window within a matched game. Windows never join the end of one game to the start of the next; if every game is shorter than 30 seconds, the peak stays unavailable.

The chart follows selected-file order, not an inferred chronological trend. Included-game rows preserve filenames, dates where available, character, opponents, time, APM, inputs and peaks. Individual replay warnings remain accessible.

## Exports and integration

Report JSON has batch schema version `1.0.0` and preserves counting methodology `1.0.0`. CSV includes overall, character and individual-game rows plus selection/exclusion counts. Clipboard text gives a readable report. CSV text is escaped against spreadsheet-formula execution, as in single-game exports.

Library consumers can use `compactGame(analysis, filename, sha256)`, `selectBatch(games, failures, includePartial)`, and `reportFor(selection, optionalLeaderKey)`. Tied leaders require an explicit key. The core has no UI or filesystem dependency. `src/batch-worker.ts` is the browser File/worker adapter; `src/batch-ui.ts` renders the report independently of the single-game view.

Synthetic tests cover weighting, tied leaders, no recurring player, UID/name/code collisions and fallbacks, renamed players, nonconsecutive/changing ports, duplicate preference, partial/invalid/zero-duration exclusions, character grouping, exports and the 50-file boundary. Browser integration additionally exercises the real worker and UI with synthetic file/change/drop events. A real replay corpus is still needed to formally validate cross-recorder/game/mapping variants.
