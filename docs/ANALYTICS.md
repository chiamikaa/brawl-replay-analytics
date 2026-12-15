# Visitor and usage analytics

GoatCounter is an optional, free hosted analytics service for reasonable public usage. It requires a publisher-owned account; visitors do not need accounts. The app does not upload replays. Tracking remains disabled until a valid counter endpoint is configured.

## Connect the dashboard

1. Create a free account at https://www.goatcounter.com/signup. Use `https://chiamikaa.github.io/brawl-replay-analytics/` as the site domain. Keep the dashboard private unless you want to share it.
2. The account code gives a dashboard such as `https://YOUR-CODE.goatcounter.com`. Its counting endpoint is `https://YOUR-CODE.goatcounter.com/count`.
3. Set the repository Actions variable `GOATCOUNTER_ENDPOINT` to that counting endpoint. This is a public collection URL, **not a secret API token**. Do not put login credentials or API tokens in it.
4. Run the Pages workflow or push an update. It supplies the variable to Vite as `VITE_GOATCOUNTER_ENDPOINT` during the build.
5. Open the live site and check the GoatCounter dashboard for the first page view. New metrics start at activation; previous visits cannot be reconstructed.

The corresponding CLI command is:

```sh
gh variable set GOATCOUNTER_ENDPOINT --repo chiamikaa/brawl-replay-analytics --body https://YOUR-CODE.goatcounter.com/count
gh workflow run pages.yml --repo chiamikaa/brawl-replay-analytics
```

To disable collection, delete the variable and rebuild/deploy. Local development and static localhost previews never send tracking requests, even when the endpoint is set.

## What is counted

- Page views on the published app's canonical path.
- Completed analysis of a selected replay, excluding the bundled example.
- Completed batch reports, once per analyzed selection (not on chart resizing or tied-player switching).
- CSV/JSON/timeline download actions and successful clipboard copies.

GoatCounter presents page views and visitor estimates along with event totals. These are usage estimates, not a measurement of whether a person liked the app. Bots, ad blockers and privacy preferences affect coverage. Opening files, failed analyses, cancelled jobs and merely switching modes are not completion events.

## Data boundaries and privacy

`src/usage.ts` accepts only a closed set of constant event names. No replay buffers, player identities, filenames, calculated APM, match statistics, incoming URL parameters, URL hashes or referrers are sent. The path and page title are constants.

`src/analytics.ts` uses the documented `/count` GET image-pixel endpoint with `crossOrigin: 'anonymous'` to omit cross-origin credentials. It loads **no remote JavaScript**, uses `referrerPolicy: 'no-referrer'` and does not attach cookies. The service necessarily receives normal request information such as the visitor IP address and browser headers, which it uses to estimate visits; see its privacy documentation. This is not a promise that no network metadata exists.

Do Not Track, Global Privacy Control, `?analytics=off`, and the app's Privacy opt-out suppress tracking. The opt-out stores a single preference flag in first-party local storage; it does not create a visitor identifier. Analytics transport failures are ignored and cannot prevent replay analysis. There is no retry loop that could multiply counts.

## Verification

Nine analytics tests cover endpoint restrictions, production-only scope, privacy preferences, one page-view per initialization, fixed payloads that exclude sensitive data, the event allowlist, live opt-out, credential-free image delivery and safe handling of a blocked transport. The original 83 analysis/batch tests also pass.

An actual successful delivery and dashboard count must be verified after the publisher account exists and the production endpoint has been configured. Tests using a mock transport are not live visitor measurements.

Official references:

- https://www.goatcounter.com/help/pixel
- https://www.goatcounter.com/help/events
- https://www.goatcounter.com/help/privacy
- https://www.goatcounter.com/help/skip-dev
