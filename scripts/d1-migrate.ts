import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'

export const DEFAULT_WRANGLER_CONFIG = '.output/server/wrangler.json'
export const DEFAULT_DB_BINDING = 'DB'

export type D1MigrationTarget = 'production' | 'preview'

export interface D1MigrationPlan {
    target: D1MigrationTarget
    branch: string
    args: Array<string>
}

interface WranglerD1Database {
    binding?: string
    migrations_dir?: string
}

function isObject(value: unknown): value is object {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseD1Database(entry: unknown): WranglerD1Database | null {
    if (!isObject(entry)) return null
    const binding =
        'binding' in entry && typeof entry.binding === 'string' ? entry.binding : undefined
    const migrations_dir =
        'migrations_dir' in entry && typeof entry.migrations_dir === 'string'
            ? entry.migrations_dir
            : undefined
    return { binding, migrations_dir }
}

export function resolveD1MigrationPlan(
    env: Record<string, string | undefined>,
    configPath: string = DEFAULT_WRANGLER_CONFIG,
): D1MigrationPlan | null {
    const branch = (env.WORKERS_CI_BRANCH ?? '').trim()
    if (branch !== 'main' && branch !== 'dev') return null

    const target: D1MigrationTarget = branch === 'main' ? 'production' : 'preview'
    const args = ['d1', 'migrations', 'apply', DEFAULT_DB_BINDING, '--remote']
    if (target === 'preview') args.push('--preview')
    args.push('--force', '--config', configPath)

    return { target, branch, args }
}

export function hasConfiguredD1Migrations(
    configPath: string = DEFAULT_WRANGLER_CONFIG,
    cwd: string = process.cwd(),
): boolean {
    const resolvedConfigPath = path.resolve(cwd, configPath)
    if (!existsSync(resolvedConfigPath)) return false

    const raw: unknown = JSON.parse(readFileSync(resolvedConfigPath, 'utf8'))
    if (!isObject(raw) || !('d1_databases' in raw) || !Array.isArray(raw.d1_databases)) return false

    const db = raw.d1_databases
        .map(parseD1Database)
        .find((entry) => entry?.binding === DEFAULT_DB_BINDING)
    if (!db?.migrations_dir) return false

    const migrationsDir = path.resolve(path.dirname(resolvedConfigPath), db.migrations_dir)
    return existsSync(migrationsDir)
}

export function resolveWranglerBin(cwd: string = process.cwd()): string {
    const localBin = path.resolve(cwd, 'node_modules/.bin/wrangler')
    return existsSync(localBin) ? localBin : 'wrangler'
}

export function runD1Migration(
    env: Record<string, string | undefined> = process.env,
    cwd: string = process.cwd(),
): D1MigrationPlan | null {
    const plan = resolveD1MigrationPlan(env)
    if (!plan) {
        const branchLabel = (env.WORKERS_CI_BRANCH ?? '').trim() || 'unset'
        process.stdout.write(
            `[d1-migrate] Skipping remote D1 migrations for branch "${branchLabel}" (only "main" and "dev" apply remote migrations).\n`,
        )
        return null
    }

    if (!hasConfiguredD1Migrations(DEFAULT_WRANGLER_CONFIG, cwd)) {
        process.stdout.write('[d1-migrate] No generated D1 migrations directory found; skipping.\n')
        return null
    }

    process.stdout.write(
        `[d1-migrate] Applying pending D1 migrations to ${plan.target} (${plan.branch})...\n`,
    )
    execFileSync(resolveWranglerBin(cwd), plan.args, {
        cwd,
        env,
        stdio: 'inherit',
    })
    return plan
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) runD1Migration()
