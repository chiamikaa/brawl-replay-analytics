# GitHub Pages deployment

Site: https://chiamikaa.github.io/brawl-replay-analytics/
Source: https://github.com/chiamikaa/brawl-replay-analytics

## Automated builds

`.github/workflows/pages.yml` runs on pushes to `main` and manual dispatch. It installs locked dependencies with pnpm 11.25.0 on Node 24, runs the tests, builds the static application, uploads `dist/`, then deploys through the `github-pages` environment. Official actions are pinned to immutable revisions. Build has read-only repository access; deployment has `pages: write` and `id-token: write`.

Repository Settings → Pages must use **GitHub Actions** as its publishing source. This follows GitHub's custom Pages deployment model:
https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages

Vite uses `base: './'` so scripts, styles, worker and optional example resolve under the repository subpath. There are no API endpoints, secrets, accounts, database or remote replay processing. Real replay bytes stay in browser memory. The only runtime fetch is the bundled synthetic example from the same site.

## Release artifacts

`npm run build` / `pnpm build` creates `dist/`, including LICENSE, NOTICE, SLIPPI-LICENSE and corresponding authored source as `source.zip`. Source packaging includes the workflow and build configuration but excludes dependencies, Git metadata and local test artifacts.

Publish a release after the workflow succeeds. The static ZIP contains `dist/`; extract it and serve via any HTTP(S) static server.

## Local preview

```sh
npm install
npm run build
npm run preview
```

On Windows, `Start-App.cmd` serves the supplied build at `http://127.0.0.1:4173/` using Python. Module workers require HTTP; do not open index.html using file://.
