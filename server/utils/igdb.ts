import { eq } from '@liry24/igdb'
import { igdbErrors, useIgdb } from '@liry24/igdb/vitehub'
import { log } from 'evlog'
import { defineCachedFunction } from 'vite-hub/cache'
import { z } from 'zod'

type IgdbQuery = { search: string } | { id: number } | { slug: string }

// Without Twitch credentials, `useIgdb()` serves its emulator in dev and test runtimes and fails
// with IGDB_CONFIG_MISSING in production.
const games = useIgdb({ timeoutMs: 5000, kv: { prefix: 'igdb-token:' } })
    .query('games')
    .fields('id', 'slug', 'name', 'cover.image_id')

// IGDB data ends up in routes and image URLs, so only safe slugs and image IDs pass.
const gamesSchema = z.array(
    z
        .object({
            id: z.number().int().positive(),
            slug: z.string().regex(gameSlugPattern),
            name: z.string().min(1),
            cover: z.object({ image_id: z.string().regex(/^\w+$/u) }).optional(),
        })
        .transform((game): GameSearchResult => ({
            igdbId: game.id,
            slug: game.slug,
            name: game.name,
            cover: game.cover
                ? `https://images.igdb.com/igdb/image/upload/t_thumb/${game.cover.image_id}.jpg`
                : null,
        })),
)

// The source is part of the cache key so emulator results never stand in for live ones.
const cachedGames = defineCachedFunction(
    async (_source: GameSearchSource, query: IgdbQuery) => {
        const [error, response] =
            'id' in query
                ? await games.where((game) => eq(game.id, query.id)).limit(1)
                : 'slug' in query
                  ? await games.where((game) => eq(game.slug, query.slug)).limit(1)
                  : await games.search(query.search).limit(10)
        // Throw so the cache serves its stale result while IGDB fails.
        if (error) throw error

        return gamesSchema.parse(response)
    },
    { name: 'igdb-games', maxAge: 3600, staleIfError: 86_400, tags: ['igdb'] },
)

export async function queryIgdbWithSource(
    query: IgdbQuery,
): Promise<{ games: Array<GameSearchResult>; source: GameSearchSource }> {
    // A query that succeeds without credentials was answered by the library's emulator.
    const { igdb } = useServerEnv()
    const source = igdb.clientId && readSecretValue(igdb.clientSecret) ? 'igdb' : 'emulator'
    try {
        return { games: await cachedGames(source, query), source }
    } catch (error) {
        // evlog serializes the error; IGDB errors carry no response bodies or credentials.
        log.error({ event: 'igdb.query_failed', error })
        throw igdbErrors.IGDB_CONFIG_MISSING.is(error)
            ? createError({
                  status: 503,
                  statusText: 'IGDB search is not configured. Saved games are still available.',
              })
            : createError({
                  status: 502,
                  statusText: 'IGDB is unavailable. Continue writing or choose a saved game.',
              })
    }
}

export async function queryIgdb(query: IgdbQuery): Promise<Array<GameSearchResult>> {
    return (await queryIgdbWithSource(query)).games
}
