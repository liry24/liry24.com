import { IgdbError } from '@liry24/igdb'
import { createIgdbEmulator } from '@liry24/igdb/emulator'
import type { useIgdb } from '@liry24/igdb/vitehub'
import { beforeEach, expect, test, vi } from 'vitest'

// Transport, tokens, timeouts and emulator gating are `@liry24/igdb`'s own tested behavior. These
// tests feed its emulator synthetic records and failures to cover what liry24.com adds on top.
const igdb = vi.hoisted(() => ({
    credentials: false,
    options: undefined as Parameters<typeof useIgdb>[0],
}))

vi.mock('vite-hub/env', () => ({
    useServerEnv: () => ({
        igdb: igdb.credentials
            ? { clientId: 'synthetic-client', clientSecret: 'synthetic-secret' }
            : {},
    }),
}))
vi.mock('vite-hub/cache', () => ({ defineCachedFunction: (fn: unknown) => fn }))
vi.mock('@liry24/igdb/vitehub', async (importOriginal) => {
    const actual = await importOriginal<{ useIgdb: typeof useIgdb }>()
    return {
        ...actual,
        useIgdb: (options: Parameters<typeof useIgdb>[0]) =>
            actual.useIgdb({ ...options, ...igdb.options }),
    }
})

beforeEach(() => {
    vi.resetModules()
    igdb.credentials = false
    igdb.options = undefined
})

test('IGDB records map to game results and report which source answered', async () => {
    igdb.options = {
        emulator: createIgdbEmulator({
            mode: 'replace',
            data: {
                games: [
                    { id: 1, slug: 'cover-game', name: 'Cover Game', cover: 5 },
                    { id: 2, slug: 'plain-game', name: 'Plain Game' },
                ],
                covers: [{ id: 5, image_id: 'co123' }],
            },
        }),
    }
    const { queryIgdbWithSource } = await import('../server/utils/igdb')

    expect(await queryIgdbWithSource({ slug: 'cover-game' })).toEqual({
        source: 'emulator',
        games: [
            {
                igdbId: 1,
                slug: 'cover-game',
                name: 'Cover Game',
                cover: 'https://images.igdb.com/igdb/image/upload/t_thumb/co123.jpg',
            },
        ],
    })
    igdb.credentials = true
    expect(await queryIgdbWithSource({ id: 2 })).toEqual({
        source: 'igdb',
        games: [{ igdbId: 2, slug: 'plain-game', name: 'Plain Game', cover: null }],
    })
})

test('unsafe IGDB records and upstream failures become a generic 502', async () => {
    igdb.options = {
        emulator: createIgdbEmulator({
            mode: 'replace',
            data: {
                games: [
                    { id: 1, slug: '../escape', name: 'Unsafe slug' },
                    { id: 2, slug: 'unsafe-cover', name: 'Unsafe cover', cover: 5 },
                ],
                covers: [{ id: 5, image_id: '../escape' }],
            },
            onQuery: ({ query }) => {
                if (query.includes('outage'))
                    throw new IgdbError('HTTP_ERROR', 'request', { status: 500 })
            },
        }),
    }
    const { queryIgdb } = await import('../server/utils/igdb')
    const unavailable = {
        status: 502,
        statusText: 'IGDB is unavailable. Continue writing or choose a saved game.',
    }

    await expect(queryIgdb({ id: 1 })).rejects.toMatchObject(unavailable)
    await expect(queryIgdb({ id: 2 })).rejects.toMatchObject(unavailable)
    await expect(queryIgdb({ search: 'outage' })).rejects.toMatchObject(unavailable)
})

test('unconfigured IGDB returns 503 so callers fall back to saved games', async () => {
    igdb.options = { emulator: false }
    const { queryIgdb } = await import('../server/utils/igdb')

    await expect(queryIgdb({ search: 'game' })).rejects.toMatchObject({ status: 503 })
})
