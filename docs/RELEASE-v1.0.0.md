# v1.0.0

First public release of Brawl Replay Analytics.

- Browser-local Brawl Online `.brep` parsing and per-player input analytics.
- Total/digital APM, input category counts, complete-window peak APM and a rolling timeline.
- CSV/JSON summary, timeline CSV and clipboard export.
- Two, three and four player layouts, including nonconsecutive ports.
- Compact replay selection and responsive analytics interface.
- Static GitHub Pages hosting; no replay uploads, backend or accounts.

## Validation and compatibility

55 automated tests pass, including comparison with the actual Slippi JS 6.7.0 InputComputer after subtracting analog-trigger events. Synthetic browser workflows, downloads and production subpath loading were checked. See [the validation report](VALIDATION.md).

Real-world Brawl/Project+, Dolphin/Emissary, team and unusual-ending variants have not yet been formally validated against a supplied replay corpus. This release accepts GameCube-compatible type-0 controller records. Classic Controller, Wii Remote and Nunchuk records are explicitly unsupported. Higher format majors, CRC corruption and inconsistent frames are rejected; usable truncated prefixes are marked partial.

## Methodology and license

Slippi-derived APM, adapted for Brawl and Project+, methodology 1.0.0. Digital L/R activations count; independent analog trigger movement does not. Only finalized gameplay frames are included when the recording provides the necessary markers.

GPL-3.0-only. The static distribution includes the corresponding source and license notices. Brawl Online and Project Slippi attribution is preserved.
