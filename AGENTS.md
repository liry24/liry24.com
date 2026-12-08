# Repository guidelines

## Local development

- After cloning or creating a worktree, run `bun install --frozen-lockfile`, then `bun dev`. ViteHub applies pending local SQLite migrations on startup; run `bun x vitehub database migrate` to migrate without starting Nuxt.
- Open `/admin` on the loopback URL shown by `bun dev` to sign in automatically as admin. Hosted environments use Pocket ID OIDC.

## Guardrails & non-obvious conventions

- **ViteHub imports**: Import ViteHub runtime APIs from `vite-hub/*` public subpaths rather than `@vite-hub/*` packages directly.
- **Server env & secrets**: Declare server env keys in `env.ts` (never add test-only flags there) and unseal `{ secret: true }` values with `readSecretValue` (`server/utils/secret.ts`), since ViteHub wraps them in `SecretEnv`.
- **Single-owner auth**: Keep authentication restricted to single-owner Pocket ID OIDC; do not enable passwordless, username, account-linking endpoints, or legacy providers.
- **Editorial assistant**: Keep admin authorization enforced at both `webChat.route.admission.authenticate` (before payload validation) and `defineAgent.invoker`. Use direct `@ai-sdk/google` only; do not reintroduce ChatGPT or Cloudflare AI Gateway fallbacks.
- **IGDB**: Use `@liry24/igdb/vitehub` natively (`.cache()`, `useIgdbQuery()`, `useIgdbMode()`, `@liry24/igdb/images`, and `@liry24/igdb/testing` in tests). Without Twitch credentials, `server/utils/igdb.ts` passes `emulator: 'fallback'` only under `nuxt dev` and `isSyntheticRuntime()`, so deployments return `IGDB_CONFIG_MISSING`. Do not declare `IGDB_USE_EMULATOR` or add IGDB-specific emulator flags.
- **Shared public R2 bucket**: `STORAGE` is a single public bucket shared by CMS media and content workspace storage, so unpublished draft/revision blobs are not isolated in a private bucket.

## Deployment & Cloudflare

- **Production freeze**: Never modify `main`, production D1 (`liry24-com`), production R2 (`liry24-com`), or Cloudflare Workers Builds `production_settings` without explicit user approval after verifying on `https://dev-liry24-com.liry.workers.dev`.
- **Cloudflare CLI**: Prefer `cf` for Cloudflare inspections and changes. Use `wrangler` only when `cf` cannot perform the operation or when validating the Nitro-generated Wrangler config.
- **Custom domain preview routing**: Keep `previews_enabled` omitted on the `liry24.com` route in `nuxt.config.ts` so preview routes never intercept sibling subdomains (`sso.liry24.com`, `memo.liry24.com`, `images.liry24.com`).
- **Release PR workflow**: Pushes to `dev` automatically open or update a Draft PR to `main` via `.github/workflows/release-pr.yml`. Mark it ready for review to run `PR quality`, and merge `dev` into `main` with a merge commit (never squash `dev` into `main`; feature PRs into `dev` remain squash-only).

## Verification

- **Standard checks**: `bun run format:check`, `bun run lint`, `bun run lint:vue`, `bun run lint:tailwind`, `bun run typecheck`, `bun run test`. Optional Nuxt diagnostics: `bun run check:doctor` (`--changed` for local edits, `--since origin/dev` for branch changes).
- **Test scope**: Cover liry24.com's own logic and wiring; do not re-test behavior a dependency already tests and guarantees (transport, token caching, retries, output formats, lease semantics, focus management).
- **Test runner & placement**: Always run Vitest (`bun run test` / `vp test run`), never `bun test`. Place tests that rely on Nuxt auto-imports or `mockNuxtImport` in `tests/nuxt/`; other `tests/` run in the Node project with explicit imports.
- **Built Worker checks**: Run `bun run build` first after `server/` edits, then `bun x wrangler deploy --dry-run --config .output/server/wrangler.json` and `LIRY24_TEST_BUILT_WORKER=true vp test run --project node tests/worker/`.
- **Browser checks**: Install Chromium with `bun x playwright install --only-shell chromium` (`--with-deps` on CI), then run `bun run test:browser:components` and (against a built Worker) `bun run test:a11y`. Set `LIRY24_TEST_ACCESSIBILITY_COLOR_SCHEME` to `light` or `dark` to audit a single scheme.

## Dependencies & patches

- Follow [update-bun-dependencies](skills/update-bun-dependencies/SKILL.md) when updating packages or migrating usage.
- `patchedDependencies` exist for upstream gaps: `better-auth` and `better-call` bound rate-limit counters (re-verify `tests/auth.test.ts` on upgrades).
- `@vite-hub/auth` declares `better-auth` and `@better-auth/drizzle-adapter` as `peerDependencies`; keep `@better-auth/drizzle-adapter` aligned with `better-auth` (with the `$better-auth` override) so the relations-v2 adapter that `advanced.database.joins: true` uses matches `better-auth` (re-verify `tests/auth.test.ts` and `tests/worker/pocket-id.test.ts` on upgrades).
