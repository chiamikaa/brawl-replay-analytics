import { fixture, state } from '../tests/fixtures.ts';
import { parseReplay } from '../src/core/parser.ts';
import { analyzeReplay } from '../src/core/statistics.ts';
for (const minutes of [3, 9, 30, 59]) {
    const bytes = fixture({ frames: minutes * 3600, ports: [1, 2, 3, 4], get: (f, p) => state({ buttons: f % (11 + p) === 1 ? 0x160 : 0, mainX: f % 23 < 5 ? .8 : 0, cY: f % 39 < 4 ? .8 : 0 }) });
    global.gc?.();
    const before = process.memoryUsage(), start = performance.now();
    const replay = await parseReplay(bytes), parsed = performance.now();
    const result = analyzeReplay(replay), finish = performance.now(), after = process.memoryUsage();
    console.log(JSON.stringify({ kind: 'synthetic-node-not-browser', minutes, fileBytes: bytes.length, parseMs: parsed - start, analysisMs: finish - parsed, totalMs: finish - start, heapDeltaBytes: after.heapUsed - before.heapUsed, arrayBufferDeltaBytes: after.arrayBuffers - before.arrayBuffers, rssDeltaBytes: after.rss - before.rss, frames: result.frames }));
}
