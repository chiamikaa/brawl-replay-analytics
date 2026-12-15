# Reusing the analytics core

The UI is optional. Everything under `src/core/` is TypeScript and depends only on browser-standard APIs, not Electron, filesystem APIs, Dolphin, Emissary, or the DOM. Node 22.18+ also provides the required APIs.

```ts
import { parseReplay, analyzeReplay, summaryJSON, rollingSeries } from './src/core/index.ts';

const bytes: Uint8Array = /* file bytes supplied by the caller */;
const replay = await parseReplay(bytes, fraction => console.log(fraction));
const analysis = analyzeReplay(replay);
const exportText = summaryJSON(analysis);
const p1 = analysis.players.find(p => p.port === 1);
const timeline = p1 ? rollingSeries(p1.events, 30) : [];
```

The parser accepts a Uint8Array and returns decoded port-major chunks plus optional metadata, warnings and completion state. `decodeController` exposes normalized axes, digital bits, raw analog L/R values, error/type, and connection state. `detectInputs` accepts two normalized states; `analyzeReplay` preserves state across all chunks and enforces the gameplay/finalized boundaries.

For a launcher, run this core in the existing worker process or adapt `src/worker.ts`; no web UI adoption is needed. An Electron/Node caller may obtain bytes using its own filesystem layer, outside this library. Use the actual in-game port number to join player data—never assume active ports are consecutive or two-player only. Reuse returned unrounded values. Keep partial/warning and unknown-game information visible.

A browser caller should transfer an ArrayBuffer into a worker as the app does. The parser's progress callback reports container byte progress; statistics are a separate final step. There is no cancellation argument at library level; terminate the worker to cancel. This app terminates previous jobs and generation-tags results to prevent stale analyses from replacing new selections.

To support another controller family, add an explicit type-aware normalization layer and tests for alias bits, analog full scale and button identities. Do not silently treat all records as GameCube. For new replay major versions, verify container and pad semantics before allowing them. Unknown critical chunks must remain a hard failure.

GPL-derived modules retain GPL-3.0-only terms and notices. Existing compatible GPL launcher integration can preserve these terms; other consumers need to assess their own licensing obligations or obtain permission. No remote repository, PR or integration request has been sent to upstream.
