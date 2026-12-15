// SPDX-License-Identifier: GPL-3.0-only
import { BATCH_LIMIT, reportFor } from './core/batch.ts';
import type { BatchReport, BatchSelection } from './core/batch.ts';
import { batchCSV, batchJSON, batchText } from './core/batch-export.ts';
import { escapeHTML as esc, downloadFile } from './ui-utils.ts';
import { trackUsage } from './analytics.ts';
const num = (v: number | null) => v === null ? '—' : v.toLocaleString(undefined, { maximumFractionDigits: 1 });
const duration = (s: number) => `${Math.floor(s / 60)}:${Math.floor(s % 60).toString().padStart(2, '0')}`;
const identityLabel = (basis: string) => basis === 'uid' ? 'User ID' : basis === 'connectCode' ? 'Connect code' : 'Display name';
export function initializeBatch(root: HTMLElement) {
    root.innerHTML = `<section class="upload-panel" aria-label="Choose batch replays"><div id="batch-dropzone" class="dropzone"><div class="dropzone-copy"><h2>Drop multiple .brep replays</h2><p class="fine">2–${BATCH_LIMIT} files · 64 MiB per file</p></div><div class="file-actions"><label class="primary file-label" for="batch-file">Choose files</label><input id="batch-file" type="file" multiple accept=".brep" class="visually-hidden"></div></div><div class="batch-options"><label><input id="batch-partial" type="checkbox"> Include partial recordings</label><span>Duplicates count once.</span></div><p class="privacy">Processed locally, one file at a time. Replay files are never uploaded.</p><div class="batch-progress-row"><p id="batch-status" role="status" aria-live="polite"></p><button id="batch-cancel" hidden>Cancel</button></div><progress id="batch-progress" max="1" value="0" hidden></progress></section><section id="batch-results" hidden aria-label="Batch player report"></section>`;
    const el = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>(`#${id}`)!;
    const result = el('batch-results'), input = el<HTMLInputElement>('batch-file'), zone = el('batch-dropzone');
    let worker: Worker | null = null, generation = 0, lastFiles: File[] = [], selection: BatchSelection | null = null, resizeObserver: ResizeObserver | null = null, reportCounted = false;
    function status(text: string, error = false) { el('batch-status').textContent = text; el('batch-status').className = error ? 'error' : 'status'; }
    function cancel() {
        if (!worker)
            return;
        generation++;
        worker.terminate();
        worker = null;
        el('batch-progress').hidden = true;
        el('batch-cancel').hidden = true;
        status('Batch analysis cancelled.');
    }
    function renderIssues(s: Pick<BatchSelection, 'issues'>) { return s.issues.length ? `<details class="warnings"><summary>${s.issues.length} file note${s.issues.length === 1 ? '' : 's'}</summary><ul>${s.issues.map(i => `<li><strong>${esc(i.fileName)}</strong>: ${esc(i.reason)}</li>`).join('')}</ul></details>` : ''; }
    function choose(s: BatchSelection) {
        resizeObserver?.disconnect();
        result.hidden = false;
        if (s.error) {
            result.innerHTML = `<section class="panel"><h2>Batch could not produce a report</h2><p class="error">${esc(s.error)}</p><p>${s.games.length} eligible games from ${s.submitted} files.</p>${renderIssues(s)}</section>`;
            return;
        }
        if (s.leaders.length === 1) {
            showReport(reportFor(s));
            return;
        }
        result.innerHTML = `<section class="panel"><h2>Choose a player</h2><p>${s.leaders.length} players tie for the most appearances (${s.leaders[0].appearances} of ${s.games.length} eligible games). Select who this report should cover.</p><div class="candidate-list">${s.leaders.map((p, i) => `<button class="candidate" data-candidate="${i}"><strong>${esc(p.name)}</strong><span>${esc(p.connectCode || (p.basis === 'uid' ? `User ID …${p.key.slice(-8)}` : 'Name only'))} · ${p.appearances} games</span></button>`).join('')}</div>${renderIssues(s)}</section>`;
        for (const button of result.querySelectorAll<HTMLButtonElement>('[data-candidate]'))
            button.onclick = () => showReport(reportFor(s, s.leaders[Number(button.dataset.candidate)].key));
    }
    function showReport(r: BatchReport) {
        if (!reportCounted) {
            trackUsage('batch-report-completed');
            reportCounted = true;
        }
        resizeObserver?.disconnect();
        const t = r.totals;
        const card = (label: string, value: string, detail = '') => `<article class="batch-stat"><span>${label}</span><strong>${value}</strong>${detail ? `<small>${detail}</small>` : ''}</article>`;
        const percentage = (n: number) => t.total ? (n / t.total * 100).toFixed(1) : '0.0';
        const max = Math.max(1, ...r.games.map(g => g.apm), t.apm), chartHeight = 180, chartWidth = Math.max(300, result.clientWidth - 48), barWidth = (chartWidth - 64) / r.games.length;
        result.innerHTML = `<div class="section-title"><div><div class="eyebrow">PLAYER REPORT</div><h2>${esc(r.player.name)}</h2><p class="file-name">${r.matched} matched games · ${duration(t.seconds)} playable · matched by ${identityLabel(r.player.basis).toLowerCase()}${r.player.connectCode ? ` · ${esc(r.player.connectCode)}` : ''}</p></div>${selection!.leaders.length > 1 ? '<button id="batch-change-player">Change player</button>' : ''}</div>
        <div class="batch-stat-grid">${card('Overall APM', num(t.apm), 'Weighted by playable time')}${card('Digital APM', num(t.digitalApm))}${card('Total inputs', num(t.total))}${card('Best 30s APM', num(t.peak30), 'Complete windows within games')}${card('Median match APM', num(r.medianGameApm))}${card('Match APM range', `${num(r.minGameApm)}–${num(r.maxGameApm)}`)}</div>
        <p class="batch-scope">${r.submitted} files selected · ${r.eligible} eligible games · ${r.matched} matched · ${r.unmatched} without an unambiguous match · ${r.duplicates} duplicates · ${r.partialsExcluded} partials excluded</p>
        ${r.player.basis === 'name' || r.games.some(g => g.partial) ? `<p class="notice">${r.player.basis === 'name' ? 'Matched by display name only. Different people sharing that name cannot be distinguished. ' : ''}${r.games.some(g => g.partial) ? 'Includes partial recording intervals.' : ''}</p>` : ''}
        <section class="panel"><div class="panel-heading"><h3>APM by game</h3><span class="chart-note">Dashed line: weighted overall APM</span></div><div class="batch-chart"><svg viewBox="0 0 ${chartWidth} ${chartHeight + 34}" role="img" aria-label="Per-game APM compared with weighted overall APM"><line x1="48" x2="${chartWidth - 16}" y1="${chartHeight - t.apm / max * (chartHeight - 20)}" y2="${chartHeight - t.apm / max * (chartHeight - 20)}" stroke="#9bafff" stroke-dasharray="5 4"/><text x="0" y="22" fill="#a7b6c9" font-size="14">${num(max)}</text><text x="20" y="${chartHeight}" fill="#a7b6c9" font-size="14">0</text>${r.games.map((g, i) => `<rect tabindex="0" aria-label="Game ${i + 1}, ${esc(g.fileName)}, ${num(g.apm)} APM" x="${48 + i * barWidth + 2}" y="${chartHeight - g.apm / max * (chartHeight - 20)}" width="${Math.max(1, barWidth - 4)}" height="${g.apm / max * (chartHeight - 20)}" fill="#72e7b0"><title>Game ${i + 1}: ${esc(g.fileName)} · ${num(g.apm)} APM · ${duration(g.seconds)}</title></rect>`).join('')}<text x="48" y="${chartHeight + 26}" fill="#a7b6c9" font-size="14">Game 1</text><text x="${chartWidth - 16}" y="${chartHeight + 26}" fill="#a7b6c9" font-size="14" text-anchor="end">Game ${r.matched}</text></svg></div><p class="chart-note">Games follow the selected file order. Individual match APM is shown; the overall rate uses total inputs / total time.</p></section>
        <section class="panel"><h3>Combined inputs</h3><div class="stack" aria-label="Combined input category shares"><span class="digital" style="width:${percentage(t.digital)}%"></span><span class="main-stick" style="width:${percentage(t.main)}%"></span><span class="c-stick" style="width:${percentage(t.cstick)}%"></span></div><div class="breakdown-counts"><span>Digital <strong>${num(t.digital)}</strong> ${percentage(t.digital)}%</span><span>Control stick <strong>${num(t.main)}</strong> ${percentage(t.main)}%</span><span>C-stick <strong>${num(t.cstick)}</strong> ${percentage(t.cstick)}%</span></div><details class="button-details"><summary>Individual digital buttons</summary><div class="button-counts">${Object.entries(r.buttonCounts).map(([k, v]) => `<span>${esc(k)} <strong>${v}</strong></span>`).join('') || 'No new digital presses.'}</div></details></section>
        <section class="panel"><h3>By character</h3><div class="table-scroll"><table class="batch-table"><thead><tr><th>Character</th><th>Game</th><th>Matches</th><th>Playtime</th><th>Weighted APM</th><th>Digital APM</th><th>Inputs</th></tr></thead><tbody>${r.characters.map(c => `<tr><th>${esc(c.character)}</th><td>${esc(c.game)}</td><td>${c.games}</td><td>${duration(c.seconds)}</td><td>${num(c.apm)}</td><td>${num(c.digitalApm)}</td><td>${num(c.total)}</td></tr>`).join('')}</tbody></table></div></section>
        <section class="panel"><h3>Included games</h3><div class="table-scroll"><table class="batch-table"><thead><tr><th>Replay</th><th>Character</th><th>Other players</th><th>Playtime</th><th>APM</th><th>Digital APM</th><th>Inputs</th><th>Peak 30s</th></tr></thead><tbody>${r.games.map((g, i) => `<tr><th><span>${i + 1}. ${esc(g.fileName)}</span><small>${g.date ? esc(new Date(g.date).toLocaleDateString()) : 'Date unavailable'} · ${esc(g.stage)}${g.partial ? ' · PARTIAL' : ''}</small></th><td>${esc(g.character)}</td><td>${g.opponents.map(esc).join(', ')}</td><td>${duration(g.seconds)}</td><td>${num(g.apm)}</td><td>${num(g.digitalApm)}</td><td>${num(g.total)}</td><td>${num(g.peak30)}</td></tr>`).join('')}</tbody></table></div></section>
        ${renderIssues(r)}<details class="panel batch-notes"><summary>Calculation and matching notes</summary><ul>${r.notes.map(n => `<li>${esc(n)}</li>`).join('')}<li>Unmatched games, invalid files, duplicate recordings and zero-duration games do not contribute to this player's totals.</li></ul>${r.games.some(g => g.warnings.length) ? `<h3>Replay notes</h3><ul>${r.games.filter(g => g.warnings.length).map(g => `<li><strong>${esc(g.fileName)}</strong>: ${g.warnings.map(esc).join(' ')}</li>`).join('')}</ul>` : ''}</details>
        <section class="export-panel"><h3>Export report</h3><div class="export-buttons"><button id="batch-csv">Report CSV</button><button id="batch-json">Report JSON</button><button id="batch-copy" class="primary">Copy report</button></div><p id="batch-export-status" role="status" aria-live="polite"></p></section>`;
        if (selection!.leaders.length > 1)
            el('batch-change-player').onclick = () => choose(selection!);
        const base = r.player.name.replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 60) || 'player';
        el('batch-csv').onclick = () => { downloadFile(`${base}-batch.csv`, batchCSV(r), 'text/csv;charset=utf-8'); trackUsage('csv-export'); };
        el('batch-json').onclick = () => { downloadFile(`${base}-batch.json`, batchJSON(r), 'application/json'); trackUsage('json-export'); };
        el('batch-copy').onclick = async () => {
            try {
                await navigator.clipboard.writeText(batchText(r));
                el('batch-export-status').textContent = 'Report copied to clipboard.';
                trackUsage('summary-copied');
            }
            catch {
                el('batch-export-status').textContent = 'Clipboard access was denied. Download CSV or JSON instead.';
            }
        };
        const previousWidth = result.clientWidth;
        resizeObserver = new ResizeObserver(() => {
            if (!root.hidden && !result.hidden && result.clientWidth > 0 && Math.abs(result.clientWidth - previousWidth) > 1)
                showReport(r);
        });
        resizeObserver.observe(result);
    }
    function load(files: File[]) {
        cancel();
        resizeObserver?.disconnect();
        const id = ++generation;
        result.hidden = true;
        selection = null;
        reportCounted = false;
        input.value = '';
        lastFiles = [];
        if (files.length < 2 || files.length > BATCH_LIMIT) {
            status(`Select between 2 and ${BATCH_LIMIT} replay files.`, true);
            return;
        }
        lastFiles = files;
        status(`Analyzing ${files.length} replays…`);
        el<HTMLProgressElement>('batch-progress').value = 0;
        el('batch-progress').hidden = false;
        el('batch-cancel').hidden = false;
        worker = new Worker(new URL('./batch-worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = ({ data }) => {
            if (id !== generation)
                return;
            if (data.type === 'progress') {
                el<HTMLProgressElement>('batch-progress').value = (data.index + data.fraction) / data.total;
                status(`${Math.min(data.index + 1, data.total)} / ${data.total} · ${data.fileName}`);
            }
            else {
                worker?.terminate();
                worker = null;
                el('batch-cancel').hidden = true;
                el('batch-progress').hidden = true;
                if (data.type === 'error')
                    status(data.message, true);
                else {
                    selection = data.selection;
                    status(`Processed ${files.length} files. ${selection!.games.length} unique games eligible.`);
                    choose(selection!);
                }
            }
        };
        worker.onerror = () => {
            if (id !== generation)
                return;
            cancel();
            status('The batch worker stopped unexpectedly. Try fewer or smaller files.', true);
        };
        worker.postMessage({ files, includePartial: el<HTMLInputElement>('batch-partial').checked });
    }
    input.onchange = () => {
        const files = Array.from(input.files ?? []);
        if (files.length)
            load(files);
    };
    el('batch-cancel').onclick = cancel;
    el<HTMLInputElement>('batch-partial').onchange = () => {
        if (lastFiles.length)
            load(lastFiles);
    };
    let depth = 0;
    zone.ondragenter = e => { e.preventDefault(); depth++; zone.classList.add('dragging'); };
    zone.ondragover = e => {
        e.preventDefault();
        if (e.dataTransfer)
            e.dataTransfer.dropEffect = 'copy';
    };
    zone.ondragleave = e => {
        e.preventDefault();
        if (--depth <= 0) {
            depth = 0;
            zone.classList.remove('dragging');
        }
    };
    zone.ondrop = e => {
        e.preventDefault();
        depth = 0;
        zone.classList.remove('dragging');
        const files = Array.from(e.dataTransfer?.files ?? []);
        if (files.length)
            load(files);
    };
    return { cancel };
}
