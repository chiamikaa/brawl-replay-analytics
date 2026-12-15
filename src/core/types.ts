// SPDX-License-Identifier: GPL-3.0-only
export type Json = Record<string, unknown>;
export interface ControllerState {
    buttons: number;
    mainX: number;
    mainY: number;
    cX: number;
    cY: number;
    analogL: number;
    analogR: number;
    connected: boolean;
    type: number;
}
export interface InputDelta {
    digital: number;
    main: number;
    cstick: number;
    buttons: string[];
}
export interface PlayerMeta {
    uid?: string;
    connectCode?: string;
    identityName?: string;
    port: number;
    name: string;
    character: string;
    characterId: number | null;
    team: number | null;
}
export interface Metadata {
    game: string;
    version: string;
    gameBuild: string;
    disc: string;
    recorder: string;
    stage: string;
    stageId: number | null;
    date: string | null;
    mode: string;
    teams: boolean;
    players: PlayerMeta[];
}
export interface FrameChunk {
    first: number;
    count: number;
    ports: number;
    pads: Map<number, Uint8Array>;
}
export interface Replay {
    uid: string;
    minor: number;
    info: Json;
    end: Json | null;
    metadata: Metadata;
    chunks: FrameChunk[];
    warnings: string[];
    partial: boolean;
    first: number;
    recordedFrames: number;
}
export interface PlayerStats extends PlayerMeta {
    digital: number;
    main: number;
    cstick: number;
    total: number;
    apm: number | null;
    digitalApm: number | null;
    peak30: number | null;
    buttonCounts: Record<string, number>;
    events: Uint8Array;
    disconnectedFrames: number;
}
export interface Analysis {
    methodology: {
        name: string;
        version: string;
        fps: number;
        threshold: number;
        initialState: string;
    };
    metadata: Metadata;
    uid: string;
    format: string;
    frames: number;
    firstFrame: number;
    lastFrame: number;
    recordedFrames: number;
    excludedTailFrames: number;
    seconds: number;
    players: PlayerStats[];
    warnings: string[];
    partial: boolean;
    result: string;
}
