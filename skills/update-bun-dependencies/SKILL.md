---
name: update-bun-dependencies
description: Update npm dependencies in a Bun workspace, check upstream changes for required migrations, and regenerate and verify bun.lock.
---

# Update Bun dependencies

1. Read `AGENTS.md`, the root and workspace manifests, and `bun.lock`. Run `bun outdated --filter '*'`. Use the locked version as the starting point, and check registry dist-tags for aliased packages and intentional prerelease lines. Review candidates outside declared ranges individually. Respect documented version constraints and update coupled packages, peers, and overrides together.
2. Find the upstream repository from package metadata. Check Releases on GitHub or the project's Git host first, including intermediate releases between the locked and target versions. For versions without a release, compare upstream source at the corresponding tags or commits. If refs are unavailable, compare the published package contents. Use source inspection to resolve compatibility details left open by release notes.
3. Check the exports, peer requirements, configuration, and runtime behavior used here. Migrate affected call sites and data when the changes require it. Compare each patched behavior with the new package, rebase patches still needed, and remove superseded patches along with their manifest entries. Check schema changes against existing migrations and verify required migration work locally under the deployment rules in `AGENTS.md`.
4. Use the Bun version pinned in `packageManager`. Run `bun install --lockfile-only` to regenerate `bun.lock` and review the resolved versions, peer changes, and patches alongside the manifest edits. Run `bun install --frozen-lockfile`, then run the checks in `AGENTS.md` for the affected runtime paths.
5. Report the updated versions, migration decisions, and validation results. Link to each upstream release or source comparison used. Give a reason for any deferred candidate.
