---
name: update-bun-dependencies
description: Update npm dependencies in a Bun workspace, check upstream changes for required migrations, and regenerate and verify bun.lock.
---

# Update Bun dependencies

1. Read `AGENTS.md`, the root and workspace manifests, and relevant `overrides` and `patchedDependencies` entries. Run `bun outdated --filter '*'` and check `bun.lock` for the currently resolved versions. Review out-of-range candidates individually and update coupled packages together. Respect documented version constraints.
2. Start with upstream GitHub Releases. Read the release notes across the range from the locked version to the proposed version, including intermediate releases. If notes are missing or leave compatibility unclear, compare the upstream source at the corresponding tags or commits. Check exports, peer requirements, configuration, and the behavior of APIs the repository uses. Use published package source if upstream refs are unavailable.
3. Update the relevant manifests and migrate affected call sites, configuration, or data as required by the upstream changes. For patched packages, compare each patched behavior with upstream and rebase patches that are still needed. Follow the repository's verification and deployment rules when checking any migration.
4. Regenerate `bun.lock` with the Bun version pinned in `packageManager`. For manifest edits, run `bun install --lockfile-only`. Review the manifest and lockfile diffs together, then run `bun install --frozen-lockfile` and the repository checks for the affected paths.
5. Report the updated versions, migrations, and verification results. Link to the GitHub Releases used or the source comparisons used as a fallback. Explain any updates that were deferred.
