# Source investigation

Reference fetched on December 14, 2026, independently from the read-only benchmark checkout.

- Brawl Online: https://github.com/sarahkittyy/brawlonline.net
- Pinned commit: **580a5e2494506cda3887b03735cd043a7a032003**
- Existing benchmark reference: `f42d8f011f1386f59bf9f30b1411f1fc23cbec67`; not changed.
- Slippi: **@slippi/slippi-js 6.7.0**, actual installed package used for cross-validation. Reference: https://unpkg.com/@slippi/slippi-js@6.7.0/dist/slippi-js.cjs.development.js

## Requested paths

All eleven requested paths exist at the pinned commit. The current `core/src/Rollback/ReplayFile.cpp` and `ReplayRecorder.cpp` are authoritative; several comments in older docs still point to their former Dolphin locations.

| Inspected path | Findings used |
| --- | --- |
| `docs/design/replays.md` | Implemented format summary, recorder lifecycle, stats scope; older design tables differ from current writer |
| `docs/brawl-memory-map.md` | Guest big-endian memory and frame-based timing; time limit example 28,800 frames for eight minutes |
| `launcher/src/replays/replay_format.ts` | Bounded metadata reads, stored-byte CRC, safe text, header/trailer logic |
| `launcher/src/replays/replay_format.test.ts` | Synthetic binary construction, metadata and result examples |
| `launcher/src/replays/highlights/replay_frames.ts` | FRMS port-major XOR decode; pad offsets; kept state across chunks |
| `launcher/src/replays/stats/brawl_stats.ts` | InputComputer-style rules, stick full scale 127, trigger threshold, initial baseline, frame denominator |
| `launcher/src/replays/stats/brawl_stats.test.ts` | Deterministic press sequences; 35 button + 35 stick events = 70 inputs/min; nonzero first frame; singles restriction |
| `harness/ppharness/replay.py` | Independent Python container/FRMS decoder and trailer/parts layout |
| `harness/tests/test_replay_stats.py` | Real replay generation requires Dolphin, peer sessions and game assets; no committed fixtures |
| `core/src/Rollback/ReplayRecorder.cpp` | Resimulation overwrites ring entries, confirmed emission, final unconfirmed tail, ENDG markers, INFO fields |
| `core/src/Rollback/ReplayFile.cpp` | Exact byte layout, compression semantics, XOR reset, checksum parts and format validation |

Additional sources: `core/include/BrawlOnline/Rollback/ReplayFile.h`, `core/include/BrawlOnline/Online/InputView.h`, `core/src/Online/InputView.cpp`, `core/src/Rollback/GameplayRollback.cpp`, `core/src/Rollback/GameplaySession.cpp`, launcher common character/stage/release tables, and component notices.

## Actual container, correcting preliminary assumptions

Header: 32 bytes, magic `89 42 52 50 0D 0A 1A 0A`, LE u16 major at 8, u16 minor at 10, u32 header size at 12, 16-byte game UID at 16. Major 1, current minor 0. Extended headers are bounded to 4,096 bytes. Future major versions are refused; higher minor versions follow upstream's skip-optional-chunks rule.

Chunks have 20-byte LE headers: FourCC, flags, stored length, raw length, CRC-32 **of stored bytes**. Flag 1 means **zlib-wrapped deflate**, not raw deflate; flag 2 means critical. `INFO`, `SETP`, `FTSP`, `FRMS`, `FTRM`, `EVNT`, `AFTR`, `ENDG` are current names. EVNT is JSON in the current writer, despite an old binary-record design table. Only INFO, ENDG and FRMS need inflation/decoding for this application. Other chunks' stored CRCs and size limits are checked, but unused compressed payloads are not inflated.

Trailer: **BRPT**, not the earlier design document's BORT; 16 bytes with ENDG offset, last frame and CRC of its first 12 bytes. This reader verifies all three against the decoded ENDG.

FRMS: LE u32 first session frame, u16 count, u8 port mask, u8 reserved zero. For each active port in ascending order: `count × 0x40` pad bytes, each byte XORed with the preceding frame **within that chunk**. Then `count × LE u32` checksums, LE u16 checksum-part count, and 20 bytes per part (`frame`, three RNG words, fighter CRC). The parser verifies exact payload size. XOR accumulators reset at chunk boundaries; the event detector's previous controller state does not.

Limits: 64 MiB file, 20,000 chunks, 216,000 total session frames (one hour); FRMS raw 1 MiB, up to 600 frames/chunk, FTRM raw 8 MiB, INFO 64 KiB, ENDG 16 KiB, smaller type-specific JSON limits. Analytics decompression also has a cumulative 64 MiB cap. Each zlib stream is read in bounded pieces into exactly its declared-size output; oversized output is canceled. The browser may allocate an internal decompressor buffer before cancellation, so these are application allocation limits, not a hard browser-process memory guarantee.

## Controller mapping

The record is **gfPadStatus**, not ordinary `GCPadStatus`:

| Field | Offset and type |
| --- | --- |
| Buttons | +0x00, big-endian u32 |
| Main X/Y | +0x30/+0x31, signed 8-bit |
| C-stick X/Y | +0x32/+0x33, signed 8-bit |
| Analog L/R | +0x34/+0x35, unsigned 8-bit |
| Error | +0x38, signed 8-bit; 0 connected |
| Controller type | +0x3C, big-endian u32; 0 GameCube-compatible |

GameCube-family recognized bits: left 0x1, right 0x2, down 0x4, up 0x8, Z 0x10, R 0x20, L 0x40, A 0x100, B 0x200, X 0x400, Y 0x800. Mask **0xF7F** excludes reserved 0x80; Start 0x1000 is also excluded to match Slippi's recognized-control policy. Signed sticks divide by **127**, without extra radial normalization; -128 remains -128/127, preserving the upstream region behavior. Trigger pressure divides by 255 and is retained but not counted.

`GameplayRollback.cpp::HostDecodePadSlot` writes standard digital buttons and ORs mapped light presses into the same +3 L/R bits when the applicable mapping recognizes them. No physical click or independently inferred pressure threshold is required here. `FixLightPresses` can adjust these recorded digital bits for negotiated mappings.

Types 1–3 (Classic, sideways Wii Remote, Nunchuk) have different axis scales and alias bits. This version deliberately refuses connected nonzero types instead of applying type-0 semantics. This is a compatibility limitation, not verified support for those mappings. A disconnected record establishes no input event; the first connected state after it is a new baseline.

## Time and finalization

`GameplaySession.cpp` invokes `Replay::OnPass` with **ops.adv_frame**, a session frame. `StartFrame()` is added separately for displayed game-frame tags. The countdown runs before session input recording; INFO's `session.startFrame` describes the countdown offset, **not a number to subtract from FRMS**. There is no Melee -123/-39 offset here.

During play, later passes replace the same ring frame, and `Advance` emits frames beyond the rollback horizon once. At `End`, the writer flushes every remaining frame, including an unconfirmed tail. `ENDG.finalFrame` is captured before that flush. We cap analysis at finalFrame inclusive and at `gameSetFrame` inclusive when nonnegative. The latter is the first session frame showing game-set or quit. AFTR is never counted. This intentionally differs from the launcher, which uses its entire decoded timeline. Missing finalFrame means finalization is unverified and results are marked partial.

The 60 frames/second convention matches the upstream stats denominator. Actual refresh timing and variant-specific PAL behavior were not experimentally measured. No claim of wall-clock precision for unverified regional variants is made.

## Differences from upstream statistics

| Behavior | Slippi 6.7.0 | Brawl Online launcher | This application |
| --- | --- | --- | --- |
| Digital | Rising edges & 0xFFF | Rising edges & 0xFFF | Explicit known gfPad bits, 0xF7F |
| Sticks | Inclusive ±0.2875 | Same regions at ±0.2875×127 | Same regions after /127 |
| Analog triggers | Each crossing from <0.3 to ≥0.3 | Same, raw threshold 0.3×255 | Excluded; digital L/R counted once |
| First observation | Requires prior frame; Melee playable-frame gate | Starts at timeline index 1 | First recorded state is baseline; no Melee gate |
| Duration | Playable frames /3,600 | Entire fighter timeline /3,600 | Confirmed gameplay interval /3,600 |
| Player count | InputComputer singles permutations | Stats restricted to singles | Independent port accumulators, 1–4 ports |
| Required data | Melee pre-frame data | Fighter memory plus pads | FRMS and optional metadata only |

Counts may differ from the launcher due to removed trigger events, reserved-bit filtering, finalization/game-set cropping, disconnection handling, and any discrepancy between pad and fighter timelines. These differences are explicit; no algorithm changes were made merely to force agreement.

## Licensing choice

Launcher source is GPL-3.0, core replay code is GPL-2.0-or-later, Slippi JS is LGPL-3.0. This derived application is distributed under **GPL-3.0-only**, with the full GPL and Slippi LGPL text preserved. The new browser adaptation and changes are identified in NOTICE. Runtime bundle code does not import Slippi; its pinned package is used only in tests. No Nintendo/Project+ game code or copyrighted character artwork is distributed.

When distributing a built copy, retain the license and relevant notices and provide corresponding source, build scripts and modifications under GPL-3.0. Integration of derived modules must preserve applicable GPL terms; a non-GPL consumer should obtain separate permission or independent legal review before reuse. This is a source/license inventory and chosen distribution approach, not a substitute for legal advice.
