import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initializeAnalytics, trackUsage, setAnalyticsOptOut } from '../src/analytics.ts';
test('browser adapter delivers credential-free pixels and stops creating requests after opt-out', () => {
    const pixels: Pixel[] = [];
    class Pixel {
        crossOrigin = '';
        referrerPolicy = '';
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        src = '';
        constructor() { pixels.push(this); }
    }
    const names = ['Image', 'location', 'navigator', 'localStorage'] as const;
    const original = names.map(name => Object.getOwnPropertyDescriptor(globalThis, name));
    const prefs = new Map<string, string>();
    try {
        Object.defineProperties(globalThis, {
            Image: { configurable: true, value: Pixel },
            location: { configurable: true, value: { href: 'https://chiamikaa.github.io/brawl-replay-analytics/' } },
            navigator: { configurable: true, value: { doNotTrack: null } },
            localStorage: { configurable: true, value: { getItem: (key: string) => prefs.get(key), setItem: (key: string, value: string) => prefs.set(key, value), removeItem: (key: string) => prefs.delete(key) } },
        });
        initializeAnalytics('https://example.goatcounter.com/count', true);
        assert.equal(pixels.length, 1);
        assert.equal(pixels[0].crossOrigin, 'anonymous');
        assert.equal(pixels[0].referrerPolicy, 'no-referrer');
        assert.equal(new URL(pixels[0].src).searchParams.get('p'), '/brawl-replay-analytics/');
        pixels[0].onload?.();
        trackUsage('batch-report-completed');
        assert.equal(pixels.length, 2);
        assert.equal(new URL(pixels[1].src).searchParams.get('e'), 'true');
        pixels[1].onerror?.(); // Blocked images must not interrupt analysis.
        setAnalyticsOptOut(true);
        trackUsage('csv-export');
        assert.equal(pixels.length, 2);
        assert.equal(prefs.size, 1);
        setAnalyticsOptOut(false);
        assert.equal(pixels.length, 2); // No duplicate page view.
        assert.equal(prefs.size, 0);
    }
    finally {
        names.forEach((name, index) => {
            if (original[index])
                Object.defineProperty(globalThis, name, original[index]!);
            else
                Reflect.deleteProperty(globalThis, name);
        });
    }
});
