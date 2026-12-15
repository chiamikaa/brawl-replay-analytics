import { test } from 'node:test';
import assert from 'node:assert/strict';
import { counterEndpoint, createUsageTracker, usageAllowed, usageRequest, SITE_ORIGIN, SITE_PATH } from '../src/usage.ts';
import type { UsageConfig, UsageEvent } from '../src/usage.ts';
const config = (patch: Partial<UsageConfig> = {}): UsageConfig => ({ endpoint: 'https://example.goatcounter.com/count', production: true, href: SITE_ORIGIN + SITE_PATH, ...patch });
test('analytics endpoint is HTTPS GoatCounter only, without embedded credentials or extra data', () => {
    assert.equal(counterEndpoint('https://example.goatcounter.com/'), 'https://example.goatcounter.com/count');
    for (const value of ['', 'http://example.goatcounter.com/count', 'https://example.goatcounter.com.evil.test/count', 'https://evil.test/count', 'https://user:secret@example.goatcounter.com/count', 'https://example.goatcounter.com/count?secret=player', 'https://example.goatcounter.com/count#secret', 'https://example.goatcounter.com/other', 'https://example.goatcounter.com:8443/count'])
        assert.equal(counterEndpoint(value), null);
});
test('tracking is disabled without configuration, on localhost, preview paths and other sites', () => {
    assert.equal(usageAllowed(config()), true);
    for (const patch of [{ endpoint: '' }, { production: false }, { href: 'http://127.0.0.1:4173/' }, { href: SITE_ORIGIN + '/some-other-project/' }, { href: SITE_ORIGIN + SITE_PATH + 'tests/test.html' }, { href: 'https://other.github.io' + SITE_PATH }])
        assert.equal(usageAllowed(config(patch)), false);
});
test('Do Not Track, Global Privacy Control and explicit opt-outs suppress every event', () => {
    for (const patch of [{ doNotTrack: '1' }, { doNotTrack: 'yes' }, { globalPrivacyControl: true }, { optOut: true }, { href: SITE_ORIGIN + SITE_PATH + '?analytics=off' }]) {
        const requests: string[] = [];
        const tracker = createUsageTracker(config(patch), url => requests.push(url));
        tracker.pageView();
        tracker.event('single-analysis-completed');
        assert.deepEqual(requests, []);
    }
});
test('page views are counted once per initialization, not by rendering or mode changes', () => {
    const requests: string[] = [];
    const tracker = createUsageTracker(config(), url => requests.push(url), () => 'cache-buster');
    tracker.pageView();
    tracker.pageView();
    assert.equal(requests.length, 1);
    assert.equal(new URL(requests[0]).searchParams.get('p'), SITE_PATH);
});
test('tracking payload excludes URL parameters, hashes, filenames, player names and referrer data', () => {
    const requests: string[] = [];
    const tracker = createUsageTracker(config({ href: SITE_ORIGIN + SITE_PATH + '?filename=PRIVATE.brep&player=Chia#private' }), url => requests.push(url), () => 'nonce');
    tracker.pageView();
    tracker.event('single-analysis-completed');
    for (const request of requests) {
        assert.doesNotMatch(request, /PRIVATE|Chia|filename|player|private/);
        const url = new URL(request);
        assert.equal(url.searchParams.get('r'), '');
        assert.deepEqual([...url.searchParams.keys()].sort(), url.searchParams.has('e') ? ['e', 'p', 'r', 'rnd', 't'] : ['p', 'r', 'rnd', 't']);
    }
});
test('only allowlisted event names can be sent; arbitrary metadata is rejected', () => {
    assert.equal(usageRequest(config().endpoint, 'private-replay-name.brep' as UsageEvent, 'nonce'), null);
    assert.equal(usageRequest(config().endpoint, '__proto__' as UsageEvent, 'nonce'), null);
    const url = new URL(usageRequest(config().endpoint, 'batch-report-completed', 'nonce')!);
    assert.equal(url.searchParams.get('e'), 'true');
    assert.equal(url.searchParams.get('p'), 'batch-report-completed');
});
test('opting out immediately stops later events and opting in does not duplicate an existing page view', () => {
    const requests: string[] = [];
    const tracker = createUsageTracker(config(), url => requests.push(url));
    tracker.pageView();
    tracker.setOptOut(true);
    tracker.event('csv-export');
    tracker.setOptOut(false);
    tracker.pageView();
    tracker.event('json-export');
    assert.equal(requests.length, 2);
});
test('blocked analytics transport cannot break replay analysis', () => {
    const tracker = createUsageTracker(config(), () => { throw new Error('Blocked'); });
    assert.doesNotThrow(() => tracker.pageView());
    assert.doesNotThrow(() => tracker.event('single-analysis-completed'));
});
