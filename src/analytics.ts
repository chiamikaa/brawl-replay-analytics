// SPDX-License-Identifier: GPL-3.0-only
import { createUsageTracker } from './usage.ts';
import type { UsageEvent } from './usage.ts';
const OPT_OUT_KEY = 'brawl-replay-analytics.analytics-disabled';
let tracker: ReturnType<typeof createUsageTracker> | null = null;
let optedOut = false;
const pendingPixels = new Set<HTMLImageElement>();
export function initializeAnalytics(endpoint: string, production: boolean) {
    try {
        optedOut = localStorage.getItem(OPT_OUT_KEY) === '1';
    }
    catch { /* No identifiers or counters are stored locally. */ }
    tracker = createUsageTracker({ endpoint, production, href: location.href, doNotTrack: navigator.doNotTrack,
        globalPrivacyControl: (navigator as Navigator & {
            globalPrivacyControl?: boolean;
        }).globalPrivacyControl, optOut: optedOut }, url => {
        // Fetch the documented counting pixel directly. No third-party script can
        // inspect this application's DOM, replay files, player names or exports.
        const pixel = new Image();
        pixel.crossOrigin = 'anonymous'; // Cross-origin CORS image requests omit credentials.
        pixel.referrerPolicy = 'no-referrer';
        pixel.onload = pixel.onerror = () => { pendingPixels.delete(pixel); };
        pendingPixels.add(pixel);
        pixel.src = url;
    });
    tracker.pageView();
}
export function trackUsage(event: UsageEvent) { tracker?.event(event); }
export function analyticsEnabled() { return tracker?.enabled ?? false; }
export function analyticsOptedOut() { return optedOut; }
export function setAnalyticsOptOut(value: boolean) {
    optedOut = value;
    tracker?.setOptOut(value);
    try {
        if (value)
            localStorage.setItem(OPT_OUT_KEY, '1');
        else
            localStorage.removeItem(OPT_OUT_KEY);
    }
    catch { /* Still applies for the current page. */ }
    if (!value)
        tracker?.pageView();
}
