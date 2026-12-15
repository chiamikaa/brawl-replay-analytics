import { mkdir, writeFile } from 'node:fs/promises';
import { fixture, state } from '../tests/fixtures.ts';
await mkdir('test-artifacts', { recursive: true });
for (const ports of [[1, 2], [1, 3, 4], [1, 2, 3, 4]]) {
    const data = fixture({ frames: 7200, ports, get: (f, p) => state({ buttons: f % (13 + p * 4) < 2 ? 0x100 : 0, mainX: f % (18 + p * 3) < 6 ? .8 : 0, cY: f % (53 + p * 4) < 4 ? .8 : 0 }) });
    await writeFile(`test-artifacts/synthetic-${ports.length}p.brep`, data);
}
await writeFile('test-artifacts/invalid.brep', 'invalid replay');
await writeFile('test-artifacts/synthetic-short.brep', fixture({ frames: 600 }));
console.log('Generated clearly labeled synthetic fixtures in test-artifacts/.');
