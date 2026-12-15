// SPDX-License-Identifier: GPL-3.0-only
import type { Analysis, PlayerStats } from './types.ts';
export const BATCH_LIMIT = 50;
export type CompactPlayer = Omit<PlayerStats, 'events'>;
export type BatchGame = Omit<Analysis, 'players'> & {
    fileName: string;
    contentHash: string;
    players: CompactPlayer[];
};
export interface BatchIssue {
    fileName: string;
    reason: string;
}
export interface Candidate {
    key: string;
    name: string;
    names: string[];
    connectCode: string;
    basis: 'uid' | 'connectCode' | 'name';
    appearances: number;
}
export interface BatchSelection {
    games: BatchGame[];
    candidates: Candidate[];
    leaders: Candidate[];
    issues: BatchIssue[];
    submitted: number;
    duplicates: number;
    partialsExcluded: number;
    error: string | null;
}
export interface Aggregate {
    games: number;
    frames: number;
    seconds: number;
    total: number;
    digital: number;
    main: number;
    cstick: number;
    apm: number;
    digitalApm: number;
    mainApm: number;
    cstickApm: number;
    peak30: number | null;
}
export interface ReportGame {
    fileName: string;
    uid: string;
    date: string | null;
    game: string;
    stage: string;
    character: string;
    opponents: string[];
    port: number;
    frames: number;
    seconds: number;
    total: number;
    digital: number;
    main: number;
    cstick: number;
    apm: number;
    digitalApm: number;
    peak30: number | null;
    partial: boolean;
    warnings: string[];
}
export interface BatchReport {
    schemaVersion: '1.0.0';
    methodology: Analysis['methodology'];
    player: Candidate;
    submitted: number;
    eligible: number;
    matched: number;
    unmatched: number;
    duplicates: number;
    partialsExcluded: number;
    totals: Aggregate;
    medianGameApm: number;
    minGameApm: number;
    maxGameApm: number;
    characters: (Aggregate & {
        character: string;
        game: string;
    })[];
    buttonCounts: Record<string, number>;
    games: ReportGame[];
    issues: BatchIssue[];
    notes: string[];
}
export function compactGame(a: Analysis, fileName: string, contentHash: string): BatchGame {
    return { ...a, fileName, contentHash, players: a.players.map(({ events, ...p }) => p) };
}
const cleanName = (name: string) => name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
const codeOf = (p: CompactPlayer) => (p.connectCode ?? '').trim().toUpperCase();
const nameOf = (p: CompactPlayer) => cleanName(p.identityName ?? '');
function resolver(games: BatchGame[]) {
    // Bridge missing IDs through a code/name only when the corpus has one unambiguous owner.
    const codeOwners = new Map<string, Set<string>>();
    const nameOwners = new Map<string, Set<string>>();
    const add = (map: Map<string, Set<string>>, alias: string, key: string) => {
        if (alias) {
            const owners = map.get(alias) ?? new Set<string>();
            owners.add(key);
            map.set(alias, owners);
        }
    };
    for (const g of games)
        for (const p of g.players)
            if (p.uid)
                add(codeOwners, codeOf(p), `uid:${p.uid}`);
    const strong = (p: CompactPlayer): string | null => {
        if (p.uid)
            return `uid:${p.uid}`;
        const code = codeOf(p), owners = codeOwners.get(code);
        if (owners && owners.size > 1)
            return null;
        return code ? (owners?.size === 1 ? [...owners][0] : `code:${code}`) : null;
    };
    for (const g of games)
        for (const p of g.players) {
            const key = strong(p);
            if (key)
                add(nameOwners, nameOf(p), key);
        }
    return (p: CompactPlayer): {
        key: string;
        basis: Candidate['basis'];
    } | null => {
        const key = strong(p);
        if (key)
            return { key, basis: key.startsWith('uid:') ? 'uid' : 'connectCode' };
        if (codeOf(p) && (codeOwners.get(codeOf(p))?.size ?? 0) > 1)
            return null;
        const name = nameOf(p);
        if (!name)
            return null;
        const owners = nameOwners.get(name);
        // An ambiguous name must never merge distinct known accounts or resolve to one by guesswork.
        if (owners && owners.size > 1)
            return null;
        return owners?.size === 1 ? { key: [...owners][0], basis: [...owners][0].startsWith('uid:') ? 'uid' : 'connectCode' } : { key: `name:${name}`, basis: 'name' };
    };
}
function gameKey(g: BatchGame): string {
    return /^[0-9a-f]{32}$/i.test(g.uid) && !/^0+$/.test(g.uid) ? `uid:${g.uid}` : `hash:${g.contentHash}`;
}
function preferred(a: BatchGame, b: BatchGame): boolean {
    return a.partial !== b.partial ? !a.partial : a.frames > b.frames;
}
export function selectBatch(input: BatchGame[], failures: BatchIssue[] = [], includePartial = false): BatchSelection {
    const submitted = input.length + failures.length;
    if (submitted > BATCH_LIMIT)
        throw new Error(`Select at most ${BATCH_LIMIT} replay files.`);
    if (submitted < 2)
        throw new Error('Select at least two replay files for a batch report.');
    const issues = [...failures], unique = new Map<string, BatchGame>();
    let duplicates = 0, partialsExcluded = 0;
    for (const game of input) {
        if (!game.contentHash)
            throw new Error('Batch games require a content hash for duplicate detection.');
        const key = gameKey(game), previous = unique.get(key);
        if (previous) {
            duplicates++;
            const replace = preferred(game, previous);
            issues.push({ fileName: replace ? previous.fileName : game.fileName, reason: 'Duplicate match; kept the most complete, longest recording.' });
            if (replace)
                unique.set(key, game);
        }
        else
            unique.set(key, game);
    }
    const games: BatchGame[] = [];
    for (const g of unique.values()) {
        if (g.frames <= 0) {
            issues.push({ fileName: g.fileName, reason: 'No playable frames.' });
            continue;
        }
        if (g.partial && !includePartial) {
            partialsExcluded++;
            issues.push({ fileName: g.fileName, reason: 'Partial recording excluded.' });
            continue;
        }
        games.push(g);
    }
    const identify = resolver(games), candidates = new Map<string, Candidate>();
    for (const game of games) {
        const perGame = new Map<string, {
            player: CompactPlayer;
            basis: Candidate['basis'];
        }[]>();
        for (const p of game.players) {
            const identity = identify(p);
            if (!identity)
                continue;
            const list = perGame.get(identity.key) ?? [];
            list.push({ player: p, basis: identity.basis });
            perGame.set(identity.key, list);
        }
        if (!perGame.size)
            issues.push({ fileName: game.fileName, reason: 'No usable or unambiguous player identity in metadata.' });
        for (const [key, matches] of perGame) {
            if (matches.length !== 1) {
                issues.push({ fileName: game.fileName, reason: `Ambiguous identity on multiple ports (${matches[0].player.name}); not counted for that player.` });
                continue;
            }
            const { player: p, basis } = matches[0], existing = candidates.get(key);
            if (existing) {
                existing.appearances++;
                if (p.identityName && (/^Player [1-4]$/.test(existing.name) || existing.name.toUpperCase() === existing.connectCode))
                    existing.name = p.name;
                if (!existing.names.includes(p.name))
                    existing.names.push(p.name);
                if (!existing.connectCode)
                    existing.connectCode = codeOf(p);
            }
            else
                candidates.set(key, { key, name: p.name, names: [p.name], connectCode: codeOf(p), basis, appearances: 1 });
        }
    }
    const sorted = [...candidates.values()].sort((a, b) => b.appearances - a.appearances || a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
    const max = sorted[0]?.appearances ?? 0;
    const error = games.length < 2 ? 'At least two unique, playable replays are needed after exclusions.' : max < 2 ? 'No recurring player was found. No identifiable player appears in at least two eligible replays.' : null;
    return { games, candidates: sorted, leaders: error ? [] : sorted.filter(p => p.appearances === max), issues, submitted, duplicates, partialsExcluded, error };
}
function aggregate(rows: ReportGame[]): Aggregate {
    const sum = (key: 'frames' | 'total' | 'digital' | 'main' | 'cstick') => rows.reduce((n, g) => n + g[key], 0);
    const frames = sum('frames'), total = sum('total'), digital = sum('digital'), main = sum('main'), cstick = sum('cstick');
    const peaks = rows.flatMap(g => g.peak30 === null ? [] : [g.peak30]);
    return { games: rows.length, frames, seconds: frames / 60, total, digital, main, cstick, apm: total * 3600 / frames, digitalApm: digital * 3600 / frames, mainApm: main * 3600 / frames, cstickApm: cstick * 3600 / frames, peak30: peaks.length ? Math.max(...peaks) : null };
}
export function reportFor(selection: BatchSelection, key?: string): BatchReport {
    if (selection.error)
        throw new Error(selection.error);
    if (!key && selection.leaders.length !== 1)
        throw new Error('Several players tie for the most appearances. Choose a player.');
    const player = selection.leaders.find(p => p.key === (key ?? selection.leaders[0]?.key));
    if (!player)
        throw new Error('Choose one of the players tied for the most appearances.');
    const identify = resolver(selection.games), rows: ReportGame[] = [], buttonCounts: Record<string, number> = {}, issues = [...selection.issues];
    for (const g of selection.games) {
        const matches = g.players.filter(p => identify(p)?.key === player.key);
        if (matches.length !== 1) {
            issues.push({ fileName: g.fileName, reason: matches.length ? 'Selected player is ambiguous on multiple ports.' : 'Selected player was not found with an unambiguous identity.' });
            continue;
        }
        const p = matches[0];
        rows.push({ fileName: g.fileName, uid: g.uid, date: g.metadata.date, game: g.metadata.game, stage: g.metadata.stage, character: p.character, opponents: g.players.filter(q => q.port !== p.port).map(q => q.name), port: p.port, frames: g.frames, seconds: g.seconds, total: p.total, digital: p.digital, main: p.main, cstick: p.cstick, apm: p.total * 3600 / g.frames, digitalApm: p.digital * 3600 / g.frames, peak30: p.peak30, partial: g.partial, warnings: g.warnings });
        for (const [button, count] of Object.entries(p.buttonCounts))
            buttonCounts[button] = (buttonCounts[button] ?? 0) + count;
    }
    if (rows.length < 2)
        throw new Error('The selected player needs at least two unambiguous matches.');
    const groups = new Map<string, ReportGame[]>();
    for (const row of rows) {
        const id = JSON.stringify([row.game, row.character]);
        const list = groups.get(id) ?? [];
        list.push(row);
        groups.set(id, list);
    }
    const values = rows.map(g => g.apm).sort((a, b) => a - b), middle = Math.floor(values.length / 2);
    const notes = [
        'Overall APM = total inputs × 3,600 / total playable frames. Longer matches carry proportionally more weight.',
        'Median and range describe individual match APM. Best 30-second APM is the highest complete window within any included game; windows never cross games.',
    ];
    if (player.basis === 'name')
        notes.push('Identity uses display names because stable IDs/connect codes are unavailable. Different people with the same name cannot be distinguished.');
    if (player.names.length > 1)
        notes.push(`This identity appears under multiple display names: ${player.names.join(', ')}.`);
    if (selection.games.some(g => g.players.some(p => !p.uid && !codeOf(p) && identify(p)?.key === player.key)))
        notes.push('Some matches rely on an unambiguous display-name fallback because their player IDs/connect codes are missing.');
    if (rows.some(g => g.partial))
        notes.push('Partial recordings are included by request; results cover only their analyzed intervals.');
    const methods = new Set(selection.games.map(g => JSON.stringify(g.methodology)));
    if (methods.size !== 1)
        throw new Error('Cannot aggregate different calculation methodologies.');
    return { schemaVersion: '1.0.0', methodology: selection.games[0].methodology, player, submitted: selection.submitted, eligible: selection.games.length, matched: rows.length, unmatched: selection.games.length - rows.length, duplicates: selection.duplicates, partialsExcluded: selection.partialsExcluded, totals: aggregate(rows), medianGameApm: values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2, minGameApm: values[0], maxGameApm: values.at(-1)!, characters: [...groups.values()].map(group => ({ ...aggregate(group), character: group[0].character, game: group[0].game })).sort((a, b) => b.frames - a.frames), buttonCounts, games: rows, issues, notes };
}
