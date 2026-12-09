import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, test } from 'vitest'

import {
    DEFAULT_WRANGLER_CONFIG,
    hasConfiguredD1Migrations,
    resolveD1MigrationPlan,
} from '../scripts/d1-migrate'

const tempDirs: Array<string> = []

afterEach(() => {
    while (tempDirs.length > 0) {
        const dir = tempDirs.pop()
        if (dir) rmSync(dir, { recursive: true, force: true })
    }
})

describe('resolveD1MigrationPlan', () => {
    test('targets production D1 without --preview on main branch', () => {
        expect(resolveD1MigrationPlan({ WORKERS_CI_BRANCH: 'main' })).toEqual({
            target: 'production',
            branch: 'main',
            args: [
                'd1',
                'migrations',
                'apply',
                'DB',
                '--remote',
                '--force',
                '--config',
                DEFAULT_WRANGLER_CONFIG,
            ],
        })
    })

    test('targets preview D1 with --preview on dev branch', () => {
        expect(resolveD1MigrationPlan({ WORKERS_CI_BRANCH: 'dev' })).toEqual({
            target: 'preview',
            branch: 'dev',
            args: [
                'd1',
                'migrations',
                'apply',
                'DB',
                '--remote',
                '--preview',
                '--force',
                '--config',
                DEFAULT_WRANGLER_CONFIG,
            ],
        })
    })

    test('skips remote D1 migrations on feature branches or when WORKERS_CI_BRANCH is unset', () => {
        expect(resolveD1MigrationPlan({ WORKERS_CI_BRANCH: 'feat/some-pr' })).toBeNull()
        expect(resolveD1MigrationPlan({ WORKERS_CI_BRANCH: '' })).toBeNull()
        expect(resolveD1MigrationPlan({})).toBeNull()
    })
})

describe('hasConfiguredD1Migrations', () => {
    test('returns true when wrangler.json declares DB with an existing migrations_dir', () => {
        const root = mkdtempSync(path.join(tmpdir(), 'liry24-d1-migrate-'))
        tempDirs.push(root)

        const serverDir = path.join(root, '.output', 'server')
        const migrationsDir = path.join(serverDir, '.vitehub', 'database', 'migrations', 'DB')
        mkdirSync(migrationsDir, { recursive: true })
        writeFileSync(
            path.join(serverDir, 'wrangler.json'),
            JSON.stringify({
                d1_databases: [
                    {
                        binding: 'DB',
                        migrations_dir: '.vitehub/database/migrations/DB',
                    },
                ],
            }),
        )

        expect(hasConfiguredD1Migrations(DEFAULT_WRANGLER_CONFIG, root)).toBe(true)
    })

    test('returns false when wrangler.json or migrations_dir is missing', () => {
        const root = mkdtempSync(path.join(tmpdir(), 'liry24-d1-migrate-empty-'))
        tempDirs.push(root)

        expect(hasConfiguredD1Migrations(DEFAULT_WRANGLER_CONFIG, root)).toBe(false)

        const serverDir = path.join(root, '.output', 'server')
        mkdirSync(serverDir, { recursive: true })
        writeFileSync(
            path.join(serverDir, 'wrangler.json'),
            JSON.stringify({
                d1_databases: [
                    {
                        binding: 'DB',
                        migrations_dir: '.vitehub/database/migrations/DB',
                    },
                ],
            }),
        )

        expect(hasConfiguredD1Migrations(DEFAULT_WRANGLER_CONFIG, root)).toBe(false)
    })
})
