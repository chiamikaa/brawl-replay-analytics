// SPDX-License-Identifier: GPL-3.0-only
// Only constant, allowlisted aggregate events leave this module. Replay objects
// and DOM content are deliberately not accepted by the tracking API.
export const SITE_ORIGIN = 'https://chiamikaa.github.io';
export const SITE_PATH = '/brawl-replay-analytics/';
export const USAGE_EVENTS = {
    'single-analysis-completed': 'Single replay analyzed',
    'batch-report-completed': 'Batch report created',
    'csv-export': 'CSV downloaded',
    'json-export': 'JSON downloaded',
    'timeline-export': 'Timeline downloaded',
    'summary-copied': 'Summary copied',
} as const;
export type UsageEvent = keyof typeof USAGE_EVENTS;
export interface UsageConfig {
    endpoint: string;
    production: boolean;
    href: string;
    doNotTrack?: string | null;
    globalPrivacyControl?: boolean;
    optOut?: boolean;
}
export function counterEndpoint(value: string): string | null {
    try {
        const url = new URL(value);
        if (url.protocol !== 'https:' || !/^[a-z0-9][a-z0-9-]*\.goatcounter\.com$/.test(url.hostname) || url.port || url.username || url.password || url.search || url.hash || !['/', '/count'].includes(url.pathname))
            return null;
        return `${url.origin}/count`;
    }
    catch {
        return null;
    }
}
export function usageAllowed(config: UsageConfig): boolean {
    if (!config.production || !counterEndpoint(config.endpoint) || config.optOut || config.globalPrivacyControl || ['1', 'yes'].includes(config.doNotTrack ?? ''))
        return false;
    try {
        const url = new URL(config.href);
        return url.origin === SITE_ORIGIN && [SITE_PATH, SITE_PATH.slice(0, -1)].includes(url.pathname) && url.searchParams.get('analytics') !== 'off';
    }
    catch {
        return false;
    }
}
export function usageRequest(endpoint: string, event: UsageEvent | null, nonce: string): string | null {
    const base = counterEndpoint(endpoint);
    if (!base)
        return null;
    if (event !== null && !Object.hasOwn(USAGE_EVENTS, event))
        return null;
    const url = new URL(base);
    url.searchParams.set('p', event ?? SITE_PATH);
    url.searchParams.set('t', event === null ? 'Brawl Replay Analytics' : USAGE_EVENTS[event]);
    url.searchParams.set('r', ''); // Do not forward incoming links, query strings or referrers.
    if (event !== null)
        url.searchParams.set('e', 'true');
    url.searchParams.set('rnd', nonce);
    return url.href;
}
export function createUsageTracker(config: UsageConfig, send: (url: string) => void, nonce: () => string = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`) {
    let pageSent = false;
    const emit = (event: UsageEvent | null) => {
        if (!usageAllowed(config))
            return false;
        const request = usageRequest(config.endpoint, event, nonce());
        if (!request)
            return false;
        try {
            send(request);
            return true;
        }
        catch {
            return false;
        }
    };
    return {
        get enabled() { return usageAllowed(config); },
        pageView() { if (pageSent)
            return false; const sent = emit(null); if (sent)
            pageSent = true; return sent; },
        event(event: UsageEvent) { return emit(event); },
        setOptOut(value: boolean) { config.optOut = value; },
    };
}
