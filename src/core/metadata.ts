// SPDX-License-Identifier: GPL-3.0-only
import type { Json, Metadata } from './types.ts';
export const object = (v: unknown): Json => v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Json : {};
export const text = (v: unknown, fallback = '', max = 96): string => typeof v === 'string' ? Array.from(v.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '')).slice(0, max).join('') : fallback;
export const integer = (v: unknown, min: number, max: number): number | null => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null;
// gmCharacterKind, NOT ftKind. Text only; no game artwork is distributed.
const chars: Record<number, string> = { 0: 'Mario', 1: 'Donkey Kong', 2: 'Link', 3: 'Samus', 4: 'Zero Suit Samus', 5: 'Yoshi', 6: 'Kirby', 7: 'Fox', 8: 'Pikachu', 9: 'Luigi', 10: 'Captain Falcon', 11: 'Ness', 12: 'Bowser', 13: 'Peach', 14: 'Zelda', 15: 'Sheik', 16: 'Ice Climbers', 17: 'Ice Climbers', 19: 'Marth', 20: 'Mr. Game & Watch', 21: 'Falco', 22: 'Ganondorf', 23: 'Wario', 24: 'Meta Knight', 25: 'Pit', 26: 'Olimar', 27: 'Lucas', 28: 'Diddy Kong', 30: 'Charizard', 32: 'Squirtle', 34: 'Ivysaur', 35: 'King Dedede', 36: 'Lucario', 37: 'Ike', 38: 'R.O.B.', 39: 'Jigglypuff', 40: 'Toon Link', 41: 'Wolf', 42: 'Snake', 43: 'Sonic', 44: 'Giga Bowser', 45: 'Wario-Man' };
const pplusChars: Record<number, string> = { 50: 'Roy', 51: 'Mewtwo', 53: 'Knuckles' };
const sharedStages: Record<number, string> = { 1: 'Battlefield', 2: 'Final Destination', 4: "Luigi’s Mansion", 13: "Yoshi’s Island", 25: 'Castle Siege', 29: 'Distant Planet', 33: 'Smashville' };
export function extractMetadata(info: Json): Metadata {
    const build = object(info.build), folder = text(build.gameBuild).split(':')[0];
    const pplus = folder === 'Project+' || (!folder && !!text(build.pplus));
    const brawl = folder === 'vBrawl' || folder === 'Brawl' || text(info.gameType) === 'Brawl';
    const game = pplus ? 'Project+' : brawl ? 'Super Smash Bros. Brawl' : folder ? `Unknown mod (${folder})` : 'Unknown game';
    const stageId = integer(info.stageId, 0, 65535);
    const players: Metadata['players'] = [];
    for (const value of Array.isArray(info.players) ? info.players.slice(0, 4) : []) {
        const p = object(value), port = integer(p.port, 1, 4), id = integer(p.characterId, 0, 255);
        if (port === null || players.some(x => x.port === port))
            continue;
        players.push({ port, uid: text(p.uid, '', 128).trim(), connectCode: text(p.connectCode).trim(), identityName: text(p.displayName).trim(), name: text(p.displayName) || text(p.connectCode) || `Player ${port}`,
            character: text(p.character) || (id !== null && (pplus || brawl) ? (chars[id] || (pplus ? pplusChars[id] : '') || `Character #${id}`) : id === null ? 'Unknown character' : `Character #${id}`),
            characterId: id, team: integer(p.teamId, 0, 3) });
    }
    const date = text(info.startTime);
    return { game, version: text(build.pplus, 'Unknown version'), gameBuild: text(build.gameBuild), disc: text(build.game, 'Unknown disc'), recorder: text(build.dolphin, 'Unknown recorder'),
        stage: text(info.stageName) || ((pplus || brawl) && stageId !== null ? (sharedStages[stageId] || (pplus && stageId === 46 ? 'Pokémon Stadium 2' : '')) : '') || (stageId === null ? 'Unknown stage' : `Stage #${stageId}`),
        stageId, date: date && Number.isFinite(Date.parse(date)) ? date : null, mode: text(info.mode, 'Unknown mode'), teams: info.isTeams === true, players: players.sort((a, b) => a.port - b.port) };
}
