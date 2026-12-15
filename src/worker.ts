// SPDX-License-Identifier: GPL-3.0-only
import { parseReplay } from './core/parser.ts';
import { analyzeReplay } from './core/statistics.ts';
self.onmessage = async (event: MessageEvent<ArrayBuffer>) => {
    try {
        const start = performance.now();
        const replay = await parseReplay(new Uint8Array(event.data), fraction => self.postMessage({ type: 'progress', fraction }));
        const result = analyzeReplay(replay);
        self.postMessage({ type: 'complete', result, elapsed: performance.now() - start });
    }
    catch (e) {
        self.postMessage({ type: 'error', message: e instanceof Error ? e.message : 'Could not analyze this replay.' });
    }
};
