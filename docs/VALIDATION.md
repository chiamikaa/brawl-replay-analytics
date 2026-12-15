# Validation and compatibility

Date: December 14, 2026 (America/New_York). The first public release retains the validation limits below. Real-replay acceptance remains open.

The v1.0.0 interface removes promotional hero/feature copy. The compact upload page, four-player analytics example, export controls and mobile layout were rechecked in Chrome, with no console errors or horizontal overflow. The calculation engine is unchanged.

## Synthetic unit and parser tests

### Optional visitor analytics

91 tests now pass: the original 83 plus eight tests for visitor-counter data boundaries and failure handling. The analytics tests use a mock transport, and do not establish that a live GoatCounter account is configured. Live collection must be checked after the publisher owns a dashboard and supplies its counting endpoint.

### Batch reports (v1.1.0)

The suite now has 83 passing tests: the original 55 plus 28 batch/identity/export tests. A browser worker processed 50 unique synthetic games (100 playable minutes, 7,500 inputs) and produced the expected weighted 75 APM; median per-game APM was 90. Other browser checks covered tied-player choice and switching, no recurring player, the 51-file rejection, duplicate/invalid/unmatched exclusions, cancellation, JSON/CSV downloads and clipboard success, mobile layout without page overflow, and returning to single replay analysis. These use synthetic input/change/drop events, not a native OS file chooser.

The three-match Chia fixture produced 345 inputs over 270 seconds, for 76.66666666666667 APM, with one unrelated game, one duplicate and one invalid file separately accounted for. The downloaded JSON was inspected. Core and browser tests remain distinct from real-replay corpus validation.

Final checks also exercised the actual compiled production batch worker: two unequal-length matches yielded the expected 75 APM with no console errors. A partial-file toggle changed the report from two full games / 75 APM to three intervals / 76.66666666666667 APM with an explicit partial warning. Downloaded CSV and JSON were read back and agreed on inputs, frames, rates, selected/matched counts and three file notes. CSV retained full precision. Temporary production test pages/data were removed by the final clean build.

55 tests cover digital press/hold/release/repeat/simultaneous buttons; all nine stick regions; exact inclusive thresholds; the four-input example; independent sticks; analog-trigger exclusion; digital L/R with and without pressure; big-endian offsets; reserved bits; disconnection baselines; cross-chunk held state; nonconsecutive ports; three/four players; teams metadata; gameplay/finalized boundaries; AFTR exclusion; zero duration; null peaks; full rolling windows and per-frame peak detection; unknown metadata; older simulation metadata; invalid magic/major/chunk sizes/flags/CRC/JSON/trailer; critical chunks; frame gaps/overlaps; and bounded inflation.

The synthetic encoder constructs actual version-1 chunk containers, compressed port-major XOR FRMS records, checksum sections and CRC/trailer fields. These are format fixtures, not recorded gameplay. They do not prove any recorder/game variant's compatibility.

## Slippi cross-validation

The test uses the **actual installed @slippi/slippi-js 6.7.0 InputComputer**, not a local reimplementation of that reference. A deterministic 5,000-frame sequence covers mixed button changes, both sticks including exact boundaries, and analog triggers. Digital/main/C-stick category counts match exactly. Our total equals Slippi's inputCount minus its triggerInputCount. The test deliberately excludes invalid/reserved button bits and supplies an initial baseline so the comparison isolates the intended methodology.

## Independent upstream decoder comparison

The actual pinned upstream `harness/ppharness/replay.py` decoded the four-player synthetic replay. An independent Python calculation agreed with the **browser-downloaded JSON** for every category:

| Port | Digital | Main stick | C-stick | Total | APM over 120 seconds |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 423 | 342 | 126 | 891 | 445.5 |
| 2 | 342 | 299 | 118 | 759 | 379.5 |
| 3 | 287 | 266 | 110 | 663 | 331.5 |
| 4 | 248 | 239 | 104 | 591 | 295.5 |

Reproduce with `scripts/compare-upstream.py` and a local checkout of the pinned upstream. This cross-check validates parsing against an independent upstream implementation, but it is still synthetic data.

## Browser integration

Checked in desktop Google Chrome and the ChatGPT in-app preview:

- Landing-page rendering, privacy messaging and methodology dialog.
- Bundled four-player binary example analyzed in a **real browser web worker**, 42 ms observed on one run; no emulator.
- Individual card values, gmCharacterKind names including Knuckles/Mewtwo, consistent player colors, category counts and percentages, SVG line series.
- Rolling-window selections, keyboard timeline inspection, short-match unavailable state and null 30-second peaks.
- Copy action reported success. Browser automation's clipboard-read API returned no text, so the clipboard payload was not independently read back.
- Summary CSV, JSON and five-second timeline CSV triggered downloads. All three saved files were then found in Downloads and their summary content inspected. The JSON values were cross-checked against upstream Python as above.
- Responsive 390×844 viewport: no horizontal overflow, cards stack, controls remain usable, chart text is 14 CSS pixels. Temporary viewport override was reset.
- Browser console returned no error logs during the checked example workflow.
- The actual production `dist/` was served at `/brawl-replay-analytics/dist/` and exercised in Chrome: all relative assets and the worker loaded, four-player analysis completed in 37 ms on one run, no console errors were reported, and chart layout resized correctly between desktop and mobile. This verifies the nested-path static build locally, not an actual GitHub Pages deployment.

Development-only `tests/browser-harness.html` additionally checked **simulated** file-input change and HTML drop events through the actual application handlers and worker: two players; three nonconsecutive ports 1/3/4; four players; sequential replacement; invalid replay error with old results hidden; short 10-second replay; five/ten/30-second window behavior. This is deliberately distinguished from a native file-dialog test or physical drag.

Native picker automation did not complete: in-app browser filechooser support timed out; Chrome automation requested extension file-URL permission. That setting was not changed. A full native-window screenshot fallback was rejected by automatic approval review because it might include an unrelated signed-in page. Testing continued using only app-scoped browser controls and the simulated-event harness. No unrelated page actions were performed.

## Synthetic performance measurements

Node 24.22.3, four players, compressed synthetic inputs, parsing plus analysis; fixture generation excluded. One run per length, no claim of statistical benchmark stability:

| Length | File bytes | Parse ms | Analysis ms | Total ms | Heap delta MiB | ArrayBuffer delta MiB | RSS delta MiB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 3 min | 38,379 | 39.5 | 15.9 | 55.4 | 3.76 | 3.35 | 10.95 |
| 9 min | 114,055 | 76.6 | 24.8 | 101.4 | 4.66 | 8.44 | 6.39 |
| 30 min | 378,789 | 208.2 | 54.4 | 262.6 | 15.56 | 22.70 | 40.86 |
| 59 min | 745,337 | 380.1 | 103.2 | 483.4 | 30.24 | 56.33 | 56.29 |

Memory values are before/after process deltas, **not peak memory**, and categories must not be summed as a guaranteed budget. Browser memory and real replay workloads (especially large stored FTRM data/CRC work) are not measured. The cited upstream nine-minute benchmark is not treated as a verified result for this application.

Reproduce: `npm run benchmark` or `node --expose-gc --experimental-strip-types scripts/benchmark.ts`.

## Real replay tests — pending samples

No `.brep` files were committed in the downloaded upstream tree or found in the named partial source checkout. The upstream real-game tests generate files by launching Dolphin with game assets; they are not suitable fixtures for this no-emulator development run. No original replay files were modified.

Please supply Brawl and Project+ examples, preferably singles plus doubles/four players, Dolphin and Emissary, different mappings, short/long matches, and a timeout/unusual ending. Keep originals in place; the app reads their bytes without writing to them. Until these are checked, none of those real-world variants is claimed verified.

## Compatibility matrix

| Variant | Status |
| --- | --- |
| Container major 1, minor 0; compressed and uncompressed FRMS | Synthetic tests passed |
| Higher minor 1.x | Read using optional-extension rules, warning; no real files tested |
| Major other than 1 | Explicit rejection |
| GameCube-compatible type-0 records | Source verified, synthetic/browser tests passed |
| Keyboard/other hardware mapped into valid type-0 digital L/R bits | Same counting semantics; actual device recordings unverified |
| Classic / Wii Remote / Nunchuk types 1–3 | Explicitly unsupported pending normalization/validation |
| Brawl and Project+ real recordings | Pending supplied fixtures |
| Dolphin and Emissary real recordings | Shared-format design; each recorder remains unverified |
| Singles / doubles / three / four players | Core synthetic tests; real variants unverified |
| Missing metadata / unknown mod | Analysis allowed with fallbacks and warnings |
| Truncated complete prefix | Partial results, clearly labeled |
| CRC corruption / frame gaps or overlaps / unknown critical chunk | Explicit rejection |
| Replay >64 MiB, >1 hour or cap violations | Explicit rejection |

## Known limitations

Game identity is conservative: RSBE01 identifies the base disc, not whether P+ is installed. Without explicit P+ release/build-folder or Brawl identity, the game is unknown. Character and stage text carried by INFO is preferred; only a small verified shared-stage lookup is embedded. Other stage IDs remain numeric. Unknown mods are not labeled with vanilla/P+ character names merely because an ID matches. Transformations are not tracked because fighter-memory decoding is intentionally omitted.

No fighter-state analytics, success/actionability interpretation, batch mode, local-directory traversal, or persistent storage is implemented. Nonzero controller families, wall-clock regional timing, real unusual endings, real winner/team-result semantics, native file-picker automation and physical drag remain unverified. These limits are disclosed rather than inferred from synthetic tests.
