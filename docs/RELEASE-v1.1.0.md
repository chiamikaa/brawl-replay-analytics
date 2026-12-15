# v1.1.0 — Batch player reports

- Separate **Batch report** mode for 2–50 replay files.
- Finds the most frequent player by recorded identity. Tied leaders require a choice; no recurring player produces an error.
- Overall and digital APM weighted by playable time, plus median/range, input totals/shares, character breakdowns, per-game comparisons and best complete 30-second rate.
- Duplicate matches count once. Partial recordings are excluded by default and can be included explicitly. Invalid and unmatched files are explained.
- Report CSV/JSON and clipboard exports; sequential worker processing with cancellation.

83 automated tests pass. Browser checks cover a 50-game batch, ties, no-common-player and limit errors, cancellation, exports, mobile layout and single-replay regression. Single-game counting methodology remains 1.0.0. Existing controller/replay compatibility limitations remain unchanged; real replay corpus validation is still pending.

See [batch methodology and matching](BATCH.md) and [validation](VALIDATION.md). GPL-3.0-only, with source and required notices included.
