# Static deployment

This is a static application with no server-side processing. Vite `base: './'` makes emitted JS, CSS, worker and synthetic example URLs relative, including under a GitHub Pages repository subpath. `dist/` is the production output; it must be served via HTTP(S).

## GitHub Pages, when publishing is approved

1. Create a GitHub repository and push this source **only after user approval**.
2. Run `npm install` and `npm run build` (or `pnpm install --frozen-lockfile` and `pnpm build`).
3. Host the contents of `dist/` using GitHub Pages (Actions deployment or a separate publishing branch). Include the corresponding source and notices required by GPL. A manual upload to any equivalent free static host also works.
4. Verify the site at `https://<account>.github.io/<repository>/`, including worker loading and the synthetic example, then try real replay imports and downloads.

An Actions workflow may install Node 24 and pnpm, run the tests/build, upload `dist` with `actions/upload-pages-artifact`, and deploy with `actions/deploy-pages`, using `contents: read`, `pages: write`, `id-token: write` and the `github-pages` environment. Pin trusted action revisions when creating that workflow. No workflow that publishes automatically is enabled in this local project.

No rewrite rules, API endpoints, secrets, paid services, database, storage bucket, remote replay processing or cross-origin resource dependencies are needed. Fonts are system-local; no character-art requests occur. The only runtime fetch is the optional bundled synthetic replay, from the same static site. Real replay bytes stay in browser memory.

To preserve GPL notices in distribution, the build script copies LICENSE, NOTICE, and Slippi's notice into `dist/`, and includes an archive of the corresponding authored source in `dist/source.zip`. The source archive excludes dependencies, local test artifacts and Git metadata; the package manifest and lockfile describe reproducible dependencies.

Preview the build locally using `npm run preview`, or a loopback static HTTP server. This task does not publish or create a remote repository.
