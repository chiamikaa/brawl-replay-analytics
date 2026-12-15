// SPDX-License-Identifier: GPL-3.0-only
import './style.css';
import { initializeAnalytics, trackUsage, analyticsEnabled, analyticsOptedOut, setAnalyticsOptOut } from './analytics.ts';
import type { UsageEvent } from './usage.ts';
import { initializeBatch } from './batch-ui.ts';
import { readableSummary, summaryCSV, summaryJSON, timelineCSV } from './core/export.ts';
import { rollingSeries } from './core/statistics.ts';
import { LIMITS } from './core/parser.ts';
import type { Analysis } from './core/types.ts';
const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `<header><a class="brand" href="./" aria-label="Brawl Replay Analytics home"><span>Brawl Replay Analytics</span></a><button id="methodButton" class="quiet">Methodology</button></header>
<main><section class="intro"><h1>Replay analysis</h1><p>Brawl Online · Brawl / Project+</p></section>
<nav class="analysis-modes" aria-label="Analysis mode"><button id="mode-single" aria-pressed="true" aria-controls="single-view">Single replay</button><button id="mode-batch" aria-pressed="false" aria-controls="batch-view">Batch report</button></nav><div id="single-view"><section class="upload-panel" aria-label="Choose replay"><div id="dropzone" class="dropzone"><div class="dropzone-copy"><h2>Drop a .brep replay</h2><p class="fine">64 MiB maximum · Format 1.x</p></div><div class="file-actions"><label class="primary file-label" for="file">Choose file</label><input id="file" type="file" accept=".brep" class="visually-hidden"><button id="example" class="text-button example-button">Load example</button></div></div><p class="privacy">Processed locally. Replay files are never uploaded.</p><div id="status" role="status" aria-live="polite"></div><progress id="progress" max="1" value="0" hidden></progress></section>
<section id="results" hidden aria-label="Replay analysis"></section></div><section id="batch-view" hidden aria-label="Batch analysis"></section>
<footer><span>v1.1.0 · GPL-3.0</span><span class="footer-links"><a href="https://github.com/chiamikaa/brawl-replay-analytics" target="_blank" rel="noreferrer">Source</a><button id="creditsButton" class="text-button">About & compatibility</button></span></footer></main>
<dialog id="method"><div class="dialog-top"><span class="eyebrow">APM METHOD / v1.0.0</span><button class="close quiet" aria-label="Close methodology">Close</button></div><h2>APM methodology</h2><p><strong>Slippi-derived APM, adapted for Brawl and Project+.</strong> This measures controller activity, including inputs during hitstun. Higher APM does not necessarily mean better play.</p><h3>Digital buttons</h3><p>Each newly pressed recognized digital button counts once. Holding and releasing do not count. Simultaneous presses count independently. L and R are digital inputs; analog trigger movement never adds an input. Start and reserved bits are excluded.</p><h3>Stick regions</h3><div class="region-grid" aria-label="Nine stick directional regions"><span>NW</span><span>N</span><span>NE</span><span>W</span><span>Neutral</span><span>E</span><span>SW</span><span>S</span><span>SE</span></div><p>Both sticks use axis thresholds of <strong>±0.2875</strong>, inclusive. Entering a different non-neutral region counts once. Moving within a region, holding a direction, and returning to neutral do not count. There is no smoothing, cooldown, or hysteresis.</p><h3>Timing</h3><p>Average APM = inputs × 3,600 ÷ playable frames, using the upstream 60 FPS convention. FRMS stores session frames after the countdown. We exclude AFTR, frames after game-set, and the unconfirmed tail after finalFrame. The first observed state is a baseline, as in the upstream statistics engine; reconnects also establish a baseline.</p><p>Rolling APM uses a trailing window. Only complete windows are shown; peak 30-second APM is unavailable for shorter intervals. Disconnected frames remain in match duration.</p><h3>Attribution & compatibility</h3><p>Adapted with attribution from <a href="https://github.com/sarahkittyy/brawlonline.net" target="_blank" rel="noreferrer">Brawl Online</a> (GPL) and compared with <a href="https://github.com/project-slippi/slippi-js/tree/v6.7.0" target="_blank" rel="noreferrer">Slippi JS 6.7.0</a> (LGPL). This application is GPL-3.0-only. No game artwork is distributed. Nintendo, Project+, and Slippi retain their respective marks.</p><p class="notice">Compatibility status: synthetic format-1.x tests only until real replays are supplied. GameCube-compatible controller records supported. Wii Remote and Classic Controller records are explicitly rejected pending validation. Unknown game/mod labels are permitted. Truncated files may yield a clearly marked complete-prefix analysis; CRC corruption is rejected.</p></dialog>`;
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const escape = (s: unknown) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const number = (n: number | null) => n === null ? '—' : n.toLocaleString(undefined, { maximumFractionDigits: 1 });
const time = (seconds: number) => `${Math.floor(seconds / 60)}:${Math.floor(seconds % 60).toString().padStart(2, '0')}`;
const colors = ['#72e7b0', '#9bafff', '#f3b86a', '#ee94ce'];
let current: Analysis | null = null, worker: Worker | null = null, windowSeconds = 30, filename = '', generation = 0, currentIsExample = false;
const dialog = el<HTMLDialogElement>('method');
el('methodButton').onclick = el('creditsButton').onclick = () => dialog.showModal();
dialog.querySelector<HTMLButtonElement>('.close')!.onclick = () => dialog.close();
dialog.onclick = e => {
    if (e.target === dialog)
        dialog.close();
};
const fileInput = el<HTMLInputElement>('file'), zone = el('dropzone');
function status(message: string, error = false) { el('status').textContent = message; el('status').className = error ? 'error' : 'status'; }
async function load(file: File, source: 'replay' | 'example' = 'replay') {
    const id = ++generation;
    worker?.terminate();
    worker = null;
    current = null;
    el('results').hidden = true;
    el('progress').hidden = true;
    fileInput.value = '';
    if (!/\.brep$/i.test(file.name)) {
        status('Choose a Brawl Online .brep replay file.', true);
        return;
    }
    if (file.size > LIMITS.file) {
        status('This replay exceeds the 64 MiB file limit.', true);
        return;
    }
    filename = file.name;
    status(`Reading ${file.name} locally…`);
    el<HTMLProgressElement>('progress').hidden = false;
    el<HTMLProgressElement>('progress').value = 0;
    try {
        const buffer = await file.arrayBuffer();
        if (id !== generation)
            return;
        worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = ({ data }) => {
            if (id !== generation)
                return;
            if (data.type === 'progress') {
                el<HTMLProgressElement>('progress').value = data.fraction;
                status(`Decoding replay locally… ${Math.round(data.fraction * 100)}%`);
            }
            else {
                el('progress').hidden = true;
                worker?.terminate();
                worker = null;
                if (data.type === 'error')
                    status(data.message, true);
                else {
                    current = data.result;
                    currentIsExample = source === 'example';
                    status(`Analyzed ${file.name} in ${Math.round(data.elapsed)} ms.`);
                    render();
                    if (!currentIsExample && current!.frames > 0)
                        trackUsage('single-analysis-completed');
                }
            }
        };
        worker.onerror = () => {
            if (id !== generation)
                return;
            worker?.terminate();
            worker = null;
            el('progress').hidden = true;
            status('The analysis worker stopped unexpectedly. Try another replay or a current browser.', true);
        };
        worker.postMessage(buffer, [buffer]);
    }
    catch (e) {
        if (id === generation) {
            el('progress').hidden = true;
            status(e instanceof Error ? e.message : 'Could not read the file.', true);
        }
    }
}
fileInput.onchange = () => {
    if ((fileInput.files?.length ?? 0) > 1) {
        status('Use Batch report to analyze multiple replays.', true);
        return;
    }
    const file = fileInput.files?.[0];
    if (file)
        void load(file);
};
el('example').onclick = async () => {
    try {
        const response = await fetch(new URL('../example-synthetic.brep', import.meta.url));
        if (!response.ok)
            throw new Error('Example could not be loaded.');
        await load(new File([await response.blob()], 'SYNTHETIC-example-4p.brep'), 'example');
    }
    catch {
        status('The synthetic example could not be loaded. Choose a local replay instead.', true);
    }
};
let dragDepth = 0;
zone.addEventListener('dragenter', e => { e.preventDefault(); dragDepth++; zone.classList.add('dragging'); });
zone.addEventListener('dragover', e => {
    e.preventDefault();
    if (e.dataTransfer)
        e.dataTransfer.dropEffect = 'copy';
});
zone.addEventListener('dragleave', e => {
    e.preventDefault();
    if (--dragDepth <= 0) {
        dragDepth = 0;
        zone.classList.remove('dragging');
    }
});
zone.addEventListener('drop', e => {
    e.preventDefault();
    dragDepth = 0;
    zone.classList.remove('dragging');
    if ((e.dataTransfer?.files.length ?? 0) > 1) {
        status('Use Batch report to analyze multiple replays.', true);
        return;
    }
    const file = e.dataTransfer?.files[0];
    if (file)
        void load(file);
});
window.addEventListener('dragover', e => e.preventDefault());
window.addEventListener('drop', e => e.preventDefault());
function download(name: string, content: string, type: string) { const url = URL.createObjectURL(new Blob([content], { type })); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
function render() {
    const a = current!;
    el('results').hidden = false;
    windowSeconds = 30;
    const players = a.players.map((p, i) => `<article class="player-card" style="--player:${colors[i]}"><div class="player-top"><span class="port">P${p.port}${p.team === null ? '' : ` · TEAM ${p.team + 1}`}</span><span class="character">${escape(p.character)}</span></div><h3>${escape(p.name)}</h3><div class="apm-value">${number(p.apm)}<span>AVG. TOTAL APM</span></div><div class="secondary-stats"><div><strong>${number(p.digitalApm)}</strong><span>Digital APM</span></div><div><strong>${number(p.total)}</strong><span>Total inputs</span></div><div><strong>${number(p.peak30)}</strong><span>Peak 30s APM</span></div></div></article>`).join('');
    el('results').innerHTML = `<div class="section-title"><div><div class="eyebrow">${a.partial ? 'PARTIAL REPLAY ANALYSIS' : 'REPLAY ANALYSIS'} · FORMAT ${a.format}</div><h2>${escape(a.metadata.stage)}</h2><p class="file-name">${escape(filename)}</p></div><span class="game-badge">${escape(a.metadata.game)}</span></div><div class="match-strip"><div><span>PLAYABLE INTERVAL</span><strong>${time(a.seconds)} <small>(${a.frames.toLocaleString()} frames)</small></strong></div><div><span>GAME VERSION</span><strong>${escape(a.metadata.version)}</strong></div><div><span>MATCH DATE</span><strong>${a.metadata.date ? escape(new Date(a.metadata.date).toLocaleString()) : 'Unavailable'}</strong></div><div><span>RESULT</span><strong>${escape(a.result)}</strong></div></div>
  ${a.warnings.length ? `<details class="warnings" open><summary>${a.warnings.length} analysis note${a.warnings.length === 1 ? '' : 's'}${a.partial ? ' · partial results' : ''}</summary><ul>${a.warnings.map(w => `<li>${escape(w)}</li>`).join('')}</ul></details>` : ''}
  <div class="player-grid">${players || '<p>No recorded controller ports.</p>'}</div>
  <section class="panel"><div class="panel-heading"><div><h3>Input activity over time</h3></div><label class="window-label">Rolling window<select id="window"><option value="5">5 seconds</option><option value="10">10 seconds</option><option value="30" selected>30 seconds</option><option value="60">60 seconds</option></select></label></div><div class="legend">${a.players.map((p, i) => `<span><i style="background:${colors[i]}"></i>${escape(p.name)} · P${p.port}</span>`).join('')}</div><div id="chart" class="chart" tabindex="0" role="img" aria-label="Rolling APM timeline. Move the pointer or use left and right arrow keys to inspect values."></div><p class="chart-note">Trailing windows at 60 FPS. Values begin after a full window. Use the pointer or arrow keys to inspect.</p></section>
  <section class="panel"><div class="panel-heading"><div><h3>Input breakdown</h3></div><div class="legend categories"><span><i class="digital"></i>Digital buttons</span><span><i class="main-stick"></i>Control stick</span><span><i class="c-stick"></i>C-stick</span></div></div>${a.players.map((p, i) => `<div class="breakdown"><div class="breakdown-name"><strong style="color:${colors[i]}">${escape(p.name)}</strong><span>${number(p.total)} inputs</span></div><div class="stack" aria-label="${escape(p.name)} input category shares">${[[p.digital, 'digital'], [p.main, 'main-stick'], [p.cstick, 'c-stick']].map(([n, c]) => `<span class="${c}" style="width:${p.total ? Number(n) / p.total * 100 : 0}%"></span>`).join('')}</div><div class="breakdown-counts">${[['Digital', p.digital], ['Control stick', p.main], ['C-stick', p.cstick]].map(([label, n]) => `<span>${label} <strong>${number(Number(n))}</strong> <small>${p.total ? (Number(n) / p.total * 100).toFixed(1) : '0.0'}%</small></span>`).join('')}</div><details class="button-details"><summary>Individual digital buttons</summary><div class="button-counts">${Object.entries(p.buttonCounts).map(([k, v]) => `<span>${escape(k)} <strong>${v}</strong></span>`).join('') || 'No new button presses.'}</div></details></div>`).join('')}</section>
  <section class="export-panel"><div><h3>Export</h3></div><div class="export-buttons"><button id="csv">Summary CSV</button><button id="json">Summary JSON</button><button id="timeline">Timeline CSV</button><button id="copy" class="primary">Copy summary</button></div><p id="exportStatus" role="status" aria-live="polite"></p></section><p class="method-foot">${escape(a.methodology.name)} · v${a.methodology.version} · ${a.excludedTailFrames} tail frames excluded</p>`;
    const base = filename.replace(/\.brep$/i, '');
    el('csv').onclick = () => { download(base + '-summary.csv', summaryCSV(a), 'text/csv;charset=utf-8'); singleUsage('csv-export'); };
    el('json').onclick = () => { download(base + '-summary.json', summaryJSON(a), 'application/json'); singleUsage('json-export'); };
    el('timeline').onclick = () => { download(base + '-timeline.csv', timelineCSV(a, windowSeconds), 'text/csv;charset=utf-8'); singleUsage('timeline-export'); };
    el('copy').onclick = async () => {
        try {
            await navigator.clipboard.writeText(readableSummary(a));
            el('exportStatus').textContent = 'Summary copied to clipboard.';
            singleUsage('summary-copied');
        }
        catch {
            el('exportStatus').textContent = 'Clipboard access was denied. Download JSON or CSV instead.';
        }
    };
    el<HTMLSelectElement>('window').onchange = e => { windowSeconds = Number((e.target as HTMLSelectElement).value); drawChart(); };
    drawChart();
    observeChartSize();
}
let chartObserver: ResizeObserver | null = null;
function observeChartSize() {
    chartObserver?.disconnect();
    const host = el('chart');
    let previousWidth = host.clientWidth;
    chartObserver = new ResizeObserver(() => {
        if (Math.abs(host.clientWidth - previousWidth) > 1) {
            previousWidth = host.clientWidth;
            if (current)
                drawChart();
        }
    });
    chartObserver.observe(host);
}
function drawChart() {
    const a = current!, host = el('chart'), series = a.players.map(p => rollingSeries(p.events, windowSeconds));
    const points = series[0] ?? [], values = series.flatMap(s => s.flatMap(p => p.apm === null ? [] : [p.apm]));
    if (!values.length) {
        host.innerHTML = `<div class="chart-empty">This interval is shorter than ${windowSeconds} seconds.<br><small>A full rolling window is needed to show APM.</small></div>`;
        return;
    }
    const width = Math.max(280, host.clientWidth), height = 280, left = 48, right = 20, top = 20, bottom = 40, max = Math.max(100, Math.ceil(Math.max(...values) / 100) * 100);
    const x = (frame: number) => left + (frame / Math.max(a.frames, 1)) * (width - left - right), y = (apm: number) => height - bottom - apm / max * (height - top - bottom);
    const grid = Array.from({ length: 5 }, (_, i) => { const value = max * i / 4; return `<line x1="${left}" y1="${y(value)}" x2="${width - right}" y2="${y(value)}" class="grid-line"/><text x="${left - 12}" y="${y(value) + 4}" text-anchor="end">${Math.round(value)}</text>`; }).join('');
    const tickCount = width < 500 ? 3 : 6;
    const ticks = Array.from({ length: tickCount }, (_, i) => { const f = a.frames * i / (tickCount - 1); return `<text x="${x(f)}" y="${height - 12}" text-anchor="middle">${time(f / 60)}</text>`; }).join('');
    host.innerHTML = `<svg viewBox="0 0 ${width} ${height}" aria-hidden="true">${grid}${ticks}${series.map((s, i) => `<path d="${s.filter(p => p.apm !== null).map((p, j) => `${j ? 'L' : 'M'}${x(p.frame).toFixed(2)},${y(p.apm!).toFixed(2)}`).join(' ')}" fill="none" stroke="${colors[i]}" stroke-width="2.5" stroke-linejoin="round"/>`).join('')}<line id="cursor" x1="0" x2="0" y1="${top}" y2="${height - bottom}" stroke="#7d8999" stroke-dasharray="4" visibility="hidden"/></svg><div id="tooltip" class="tooltip" role="status" hidden></div>`;
    let selected = 0;
    const show = (index: number) => { selected = Math.max(0, Math.min(points.length - 1, index)); const point = points[selected], tip = el('tooltip'); tip.hidden = false; tip.innerHTML = `<strong>${time(point.frame / 60)}</strong>${series.map((s, i) => `<span style="color:${colors[i]}">${escape(a.players[i].name)}: ${number(s[selected].apm)} APM</span>`).join('')}`; const cursor = document.getElementById('cursor')!; cursor.setAttribute('x1', String(x(point.frame))); cursor.setAttribute('x2', String(x(point.frame))); cursor.setAttribute('visibility', 'visible'); };
    host.onpointermove = e => { const r = host.getBoundingClientRect(), frame = Math.max(0, Math.min(a.frames, ((e.clientX - r.left) / r.width * width - left) / (width - left - right) * a.frames)); show(Math.round(frame / 60) - 1); };
    host.onpointerleave = () => { el('tooltip').hidden = true; document.getElementById('cursor')?.setAttribute('visibility', 'hidden'); };
    host.onkeydown = e => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            show(selected + (e.key === 'ArrowRight' ? 1 : -1));
        }
    };
}
const batchUI = initializeBatch(el('batch-view'));
function setMode(batch: boolean) {
    if (worker) {
        generation++;
        worker.terminate();
        worker = null;
        el('progress').hidden = true;
        status('Analysis cancelled.');
    }
    if (!batch)
        batchUI.cancel();
    el('single-view').hidden = batch;
    el('batch-view').hidden = !batch;
    el('mode-single').setAttribute('aria-pressed', String(!batch));
    el('mode-batch').setAttribute('aria-pressed', String(batch));
}
el('mode-single').onclick = () => setMode(false);
el('mode-batch').onclick = () => setMode(true);
function singleUsage(event: UsageEvent) { if (!currentIsExample)
    trackUsage(event); }
initializeAnalytics(import.meta.env.VITE_GOATCOUNTER_ENDPOINT ?? '', import.meta.env.PROD);
const privacyDialog = document.createElement('dialog');
privacyDialog.id = 'privacy-dialog';
privacyDialog.innerHTML = `<div class="dialog-top"><h2>Privacy</h2><button id="privacy-close" class="quiet">Close</button></div><p>Replay files, player identities, filenames and exported statistics stay on your device.</p><p>When enabled, GoatCounter receives a page-view count and fixed usage events for completed analyses and exports. It receives basic request information, including IP address and browser headers, to estimate visitors. We do not send URL parameters, referrers or replay data, and do not load third-party tracking scripts.</p><p>Browser Do Not Track and Global Privacy Control settings are respected. No tracking cookies or persistent visitor IDs are created by this app.</p><p id="privacy-status"></p><button id="privacy-toggle"></button><p class="fine">Your opt-out preference is stored only in this browser. Counts can be affected by blockers and bots.</p><p><a href="https://www.goatcounter.com/help/privacy" target="_blank" rel="noreferrer">GoatCounter privacy information</a></p>`;
document.body.appendChild(privacyDialog);
const privacyButton = document.createElement('button');
privacyButton.id = 'privacy-button';
privacyButton.className = 'text-button';
privacyButton.textContent = 'Privacy';
document.querySelector('.footer-links')!.appendChild(privacyButton);
function refreshPrivacy() {
    el('privacy-status').textContent = analyticsEnabled() ? 'Anonymous usage analytics is enabled for this page.' : 'No usage analytics is being sent from this page. Browser privacy preferences take priority.';
    el('privacy-toggle').textContent = analyticsOptedOut() ? 'Allow usage analytics in this browser' : 'Opt out in this browser';
}
privacyButton.onclick = () => { refreshPrivacy(); privacyDialog.showModal(); };
el('privacy-close').onclick = () => privacyDialog.close();
privacyDialog.onclick = e => { if (e.target === privacyDialog)
    privacyDialog.close(); };
el('privacy-toggle').onclick = () => { setAnalyticsOptOut(!analyticsOptedOut()); refreshPrivacy(); };
