import { eq } from '@liry24/igdb'
import { igdbErrors, useIgdb } from '@liry24/igdb/vitehub'
import { log } from 'evlog'
import { defineCachedFunction } from 'vite-hub/cache'
import { z } from 'zod'

type IgdbQuery = { search: string } | { id: number } | { slug: string }

const IGDB_TIMEOUT_MS = 5000
// Twitch tokens share the CACHE namespace with Nitro's cache entries.
const IGDB_TOKEN_CACHE_PREFIX = 'igdb-token:'

let emulatorLogged = false

function isNonProductionRuntime(): boolean {
    return (
        (import.meta.dev && !readProcessEnv('VITEST')) ||
        readProcessEnv('LIRY24_TEST_LOCAL') === 'true' ||
        readProcessEnv('APP_ENV') === 'test'
    )
}

function hasIgdbCredentials(): boolean {
    try {
        const { igdb } = useServerEnv()
        return Boolean(igdb.clientId && readSecretValue(igdb.clientSecret))
    } catch {
        return false
    }
}

/**
 * Production never uses the emulator. Tests opt in with `LIRY24_IGDB_EMULATOR`, and the dev server
 * falls back to it while Twitch credentials are missing.
 */
export function isIgdbEmulatorEnabled(): boolean {
    if (!isNonProductionRuntime()) return false

    if (readProcessEnv('LIRY24_IGDB_EMULATOR') === 'true') return true

    return import.meta.dev && !readProcessEnv('VITEST') && !hasIgdbCredentials()
}

function igdbFailure(error: unknown) {
    if (igdbErrors.IGDB_CONFIG_MISSING.is(error)) {
        log.error({ event: 'igdb.credentials_missing', envKey: error.data.envKey ?? null })
        return createError({
            status: 503,
            statusText: 'IGDB search is not configured. Saved games are still available.',
        })
    }
    log.error(
        igdbErrors.is(error)
            ? { event: 'igdb.request_failed', code: error.code, why: error.why, ...error.data }
            : {
                  event: 'igdb.unexpected_error',
                  name: error instanceof Error ? error.name : 'UnknownError',
              },
    )
    return createError({
        status: 502,
        statusText: 'IGDB is unavailable. Continue writing or choose a saved game.',
    })
}

const resultSchema = z.array(
    z.object({
        id: z.number().int().positive(),
        slug: z.string().regex(gameSlugPattern),
        name: z.string().min(1),
        cover: z.object({ image_id: z.string().regex(/^[a-zA-Z0-9_]+$/) }).optional(),
    }),
)

async function runIgdbQuery(query: IgdbQuery, emulator: boolean): Promise<Array<unknown>> {
    const games = useIgdb({
        emulator,
        timeoutMs: IGDB_TIMEOUT_MS,
        kv: {
            prefix: IGDB_TOKEN_CACHE_PREFIX,
            onError: (_error, operation) =>
                log.warn({ event: 'igdb.token_cache_failed', operation }),
        },
    })
        .query('games')
        .fields('id', 'slug', 'name', 'cover.image_id')

    const [error, response] =
        'id' in query
            ? await games.where((game) => eq(game.id, query.id)).limit(1)
            : 'slug' in query
              ? await games.where((game) => eq(game.slug, query.slug)).limit(1)
              : await games.search(query.search).limit(10)
    // Throw so a cached query can serve its stale result when IGDB fails.
    if (error) throw error

    return response
}

function igdbQueryKey(query: IgdbQuery): string {
    if ('id' in query) return `id:${query.id}`
    if ('slug' in query) return `slug:${query.slug}`
    return `search:${query.search.toLowerCase().trim()}`
}

const cachedLiveIgdbQuery = defineCachedFunction(
    async (_cacheKey: string, query: IgdbQuery) => await runIgdbQuery(query, false),
    {
        name: 'igdb-query',
        maxAge: 3600,
        staleIfError: 86_400,
        tags: ['igdb'],
        getKey: (cacheKey: string) => cacheKey,
    },
)

export async function queryIgdbWithSource(
    query: IgdbQuery,
): Promise<{ games: Array<GameSearchResult>; source: GameSearchSource }> {
    const emulator = isIgdbEmulatorEnabled()
    if (emulator && !emulatorLogged) {
        emulatorLogged = true
        log.info({ event: 'igdb.emulator_active' })
    }

    let response: Array<unknown>
    try {
        response =
            !emulator && readProcessEnv('VITEST') !== 'true'
                ? await cachedLiveIgdbQuery(igdbQueryKey(query), query)
                : await runIgdbQuery(query, emulator)
    } catch (error) {
        throw igdbFailure(error)
    }

    const parsed = resultSchema.safeParse(response)
    if (!parsed.success) {
        log.error({
            event: 'igdb.response_invalid',
            issueCount: parsed.error.issues.length,
            issues: parsed.error.issues.slice(0, 5).map((issue) => ({
                path: issue.path.join('.'),
                code: issue.code,
                message: issue.message,
            })),
        })
        throw createError({
            status: 502,
            statusText: 'IGDB is unavailable. Continue writing or choose a saved game.',
        })
    }

    return {
        source: emulator ? 'emulator' : 'igdb',
        games: parsed.data.map((game) => ({
            igdbId: game.id,
            slug: game.slug,
            name: game.name,
            cover: game.cover
                ? `https://images.igdb.com/igdb/image/upload/t_thumb/${game.cover.image_id}.jpg`
                : null,
        })),
    }
}

export async function queryIgdb(query: IgdbQuery): Promise<Array<GameSearchResult>> {
    return (await queryIgdbWithSource(query)).games
}
