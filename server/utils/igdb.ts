import { eq } from '@liry24/igdb'
import { igdbImageUrl } from '@liry24/igdb/images'
import { igdbErrors, useIgdbMode, useIgdbQuery } from '@liry24/igdb/vitehub'
import { log } from 'evlog'
import { z } from 'zod'

type IgdbQuery = { search: string } | { id: number } | { slug: string }

// IGDB slugs end up in routes, so only safe ones pass. `igdbImageUrl()` drops unsafe image IDs.
const gamesSchema = z.array(
    z
        .object({
            id: z.number().int().positive(),
            slug: z.string().regex(gameSlugPattern),
            name: z.string().min(1),
            cover: z.object({ image_id: z.string() }).optional(),
        })
        .transform((game): GameSearchResult => ({
            igdbId: game.id,
            slug: game.slug,
            name: game.name,
            cover: igdbImageUrl(game.cover?.image_id, 'thumb') ?? null,
        })),
)

export async function queryIgdbWithSource(
    query: IgdbQuery,
): Promise<{ games: Array<GameSearchResult>; source: GameSearchSource }> {
    // Without Twitch credentials, fixture data answers only under `nuxt dev` and synthetic tests.
    // Deployments return IGDB_CONFIG_MISSING instead.
    const igdbOptions = {
        timeout: 5000,
        emulator: import.meta.dev || isSyntheticRuntime() ? 'fallback' : undefined,
    } as const
    const games = useIgdbQuery('games', igdbOptions)
        .fields('id', 'slug', 'name', 'cover.image_id')
        .cache({ maxAge: 3600, staleIfError: 86_400 })
    const [error, rows] =
        'id' in query
            ? await games.where((game) => eq(game.id, query.id)).limit(1)
            : 'slug' in query
              ? await games.where((game) => eq(game.slug, query.slug)).limit(1)
              : await games.search(query.search).limit(10)
    const parsed = gamesSchema.safeParse(rows)
    if (error || !parsed.success) {
        // evlog serializes the error; IGDB errors carry no response bodies or credentials.
        log.error({ event: 'igdb.query_failed', error: error ?? parsed.error })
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

    return { games: parsed.data, source: useIgdbMode(igdbOptions) === 'live' ? 'igdb' : 'emulator' }
}

export async function queryIgdb(query: IgdbQuery): Promise<Array<GameSearchResult>> {
    return (await queryIgdbWithSource(query)).games
}
