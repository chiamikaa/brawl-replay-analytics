# Brawl Replay Analytics

A standalone, browser-only `.brep` controller-input analyzer. Drop a replay to calculate per-player APM, digital APM, category counts, complete-window peak APM, and a rolling timeline. Export CSV/JSON or copy a readable summary. No emulator, game, accounts, backend, database, replay uploads, or paid services.

**Release status: local validation build, not a real-replay-verified release.** The core and browser example are tested with synthetic data. Real Brawl, Project+, Dolphin, Emissary, doubles, timeout, and older-recording compatibility remains unverified until actual replay samples are provided. Only GameCube-compatible `gfPadStatus` records (type 0) are currently accepted; other families fail explicitly. Digital L/R mappings, including the upstream mapped light-press bits, are honored.

## Start locally

Requires Node 22.18+ (Node 24 recommended) and npm or pnpm. In this directory:

```sh
npm install
npm run dev
```

Open the Local URL printed by Vite. Select a `.brep` file or drop it on the upload area. Processing starts immediately. The clearly labeled **synthetic example** exercises the same binary parser and worker without needing a replay. It is generated test data, not a recorded match.

On this Windows machine, the supplied production build can also be started by double-clicking `Start-App.cmd` (requires the installed Python). Keep its server window open and visit `http://127.0.0.1:4173`. This avoids reinstalling Node dependencies just to use the build.

```sh
npm test
npm run build
npm run preview
```

Equivalent pnpm commands: `pnpm install`, `pnpm dev`, `pnpm test`, `pnpm build`, `pnpm preview`. The lockfile is `pnpm-lock.yaml`. The application has **zero production package dependencies**; Vite and TypeScript build it, and the pinned Slippi package is a test-only dependency.

If this machine's sandboxed pnpm wrapper tries to install itself again, use the dependency tools directly after installation:

```sh
node --experimental-strip-types --test tests/*.test.ts
node node_modules/typescript/bin/tsc --noEmit
node node_modules/vite/bin/vite.js build
node node_modules/vite/bin/vite.js --host 127.0.0.1
```

The production site is in `dist/`. Serve it over localhost or HTTPS; do not open `index.html` with `file://` because module workers require an HTTP origin. To preview without build tools:

```sh
python -m http.server 4173 --bind 127.0.0.1 --directory dist
```

Modern browsers need module workers and `DecompressionStream('deflate')`. Chrome was checked; Safari and Firefox were not checked. Clipboard access depends on browser permission and secure-context support.

## Project map

| Module | Responsibility |
| --- | --- |
| `src/core/parser.ts` | Bounded container parsing, stored CRC, zlib decompression, FRMS XOR decoding |
| `src/core/metadata.ts` | Safe display text, game identity, port mapping, conservative character/stage names |
| `src/core/controller.ts` | Big-endian `gfPadStatus` decoding and recognized digital buttons |
| `src/core/events.ts` | Digital rising edges and nine-region stick transitions |
| `src/core/statistics.ts` | Frame boundaries, aggregate and rolling APM, complete-window peaks |
| `src/core/export.ts` | CSV, JSON and readable summary; spreadsheet formula escaping |
| `src/core/index.ts` | Reusable library exports |
| `src/worker.ts` | Transferable input buffer, progress, isolated parsing/analysis |
| `src/main.ts`, `src/style.css` | Responsive frontend, SVG chart and exports |
| `tests/` | Deterministic binary fixtures and unit/cross-validation tests |

## Documentation

- [Investigation and pinned upstream reference](docs/INVESTIGATION.md)
- [Calculation methodology](docs/METHODOLOGY.md)
- [Validation results, compatibility and limitations](docs/VALIDATION.md)
- [Static hosting and GitHub Pages](docs/DEPLOYMENT.md)
- [Core integration guide](docs/INTEGRATION.md)
- [License and attribution](NOTICE), [GPL-3.0 license](LICENSE)

No remote Git repository, deployment, pull request, or developer contact is created by this project. Deployment is a separate, user-approved step.
