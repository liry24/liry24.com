import { eq, inArray } from '@liry24/igdb'
import { igdbImageUrl } from '@liry24/igdb/images'
import { igdbErrors, useIgdbMode, useIgdbQuery } from '@liry24/igdb/vitehub'
import { log } from 'evlog'
import { z } from 'zod'

type IgdbQuery =
    | { search: string }
    | { id: number }
    | { ids: ReadonlyArray<number> }
    | { slug: string }
    | { slugs: ReadonlyArray<string> }

// IGDB slugs end up in routes, so only safe ones pass. `igdbImageUrl()` drops unsafe image IDs.
const gameRowSchema = z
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
    }))

const gamesSchema = z.array(gameRowSchema)

function throwIgdbError(error: unknown): never {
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

export async function queryIgdbWithSource(
    query: IgdbQuery,
    options?: { signal?: AbortSignal },
): Promise<{ games: Array<GameSearchResult>; source: GameSearchSource }> {
    // Without Twitch credentials, fixture data answers only under `nuxt dev` and synthetic tests.
    // Deployments return IGDB_CONFIG_MISSING instead.
    const igdbOptions = {
        timeout: 5000,
        emulator: import.meta.dev || isSyntheticRuntime() ? 'fallback' : undefined,
    } as const
    const source: GameSearchSource = useIgdbMode(igdbOptions) === 'live' ? 'igdb' : 'emulator'

    if ('ids' in query && query.ids.length === 0) return { games: [], source }
    if ('slugs' in query && query.slugs.length === 0) return { games: [], source }

    const requestOptions = options?.signal ? { signal: options.signal } : undefined
    const games = useIgdbQuery('games', igdbOptions)
        .fields('id', 'slug', 'name', 'cover.image_id')
        .cache({ maxAge: 3600, staleIfError: 86_400 })
    const [error, rows] =
        'id' in query
            ? await games
                  .where((game) => eq(game.id, query.id))
                  .limit(1)
                  .execute(requestOptions)
            : 'ids' in query
              ? await games
                    .where((game) => inArray(game.id, [...query.ids]))
                    .limit(Math.min(query.ids.length, 500))
                    .execute(requestOptions)
              : 'slug' in query
                ? await games
                      .where((game) => eq(game.slug, query.slug))
                      .limit(1)
                      .execute(requestOptions)
                : 'slugs' in query
                  ? await games
                        .where((game) => inArray(game.slug, [...query.slugs]))
                        .limit(Math.min(query.slugs.length, 500))
                        .execute(requestOptions)
                  : await games.search(query.search).limit(10).execute(requestOptions)

    if (error) throwIgdbError(error)

    if ('search' in query) {
        if (!Array.isArray(rows)) throwIgdbError(new Error('IGDB search returned non-array rows'))
        const valid: Array<GameSearchResult> = []
        for (const row of rows) {
            const parsed = gameRowSchema.safeParse(row)
            if (parsed.success) valid.push(parsed.data)
            else log.warn({ event: 'igdb.search_row_skipped', error: parsed.error })
        }
        return { games: valid, source }
    }

    const parsed = gamesSchema.safeParse(rows)
    if (!parsed.success) throwIgdbError(parsed.error)

    return { games: parsed.data, source }
}

export async function queryIgdb(query: IgdbQuery): Promise<Array<GameSearchResult>> {
    return (await queryIgdbWithSource(query)).games
}
