// SPDX-License-Identifier: GPL-3.0-only
import { parseReplay, LIMITS } from './core/parser.ts';
import { analyzeReplay } from './core/statistics.ts';
import { compactGame, selectBatch, BATCH_LIMIT } from './core/batch.ts';
import type { BatchGame, BatchIssue } from './core/batch.ts';
self.onmessage = async ({ data }: MessageEvent<{
    files: File[];
    includePartial: boolean;
}>) => {
    try {
        if (data.files.length < 2 || data.files.length > BATCH_LIMIT)
            throw new Error(`Select between 2 and ${BATCH_LIMIT} replay files.`);
        const games: BatchGame[] = [], issues: BatchIssue[] = [];
        for (let i = 0; i < data.files.length; i++) {
            const file = data.files[i];
            try {
                if (!/\.brep$/i.test(file.name))
                    throw new Error('Not a .brep file.');
                if (file.size > LIMITS.file)
                    throw new Error('Exceeds the 64 MiB file limit.');
                const bytes = await file.arrayBuffer();
                const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2, '0')).join('');
                const replay = await parseReplay(new Uint8Array(bytes), fraction => self.postMessage({ type: 'progress', index: i, total: data.files.length, fileName: file.name, fraction }));
                games.push(compactGame(analyzeReplay(replay), file.name, hash));
            }
            catch (e) {
                issues.push({ fileName: file.name, reason: e instanceof Error ? e.message : 'Could not analyze replay.' });
            }
            self.postMessage({ type: 'progress', index: i + 1, total: data.files.length, fileName: file.name, fraction: 0 });
        }
        self.postMessage({ type: 'complete', selection: selectBatch(games, issues, data.includePartial) });
    }
    catch (e) {
        self.postMessage({ type: 'error', message: e instanceof Error ? e.message : 'Batch analysis failed.' });
    }
};
