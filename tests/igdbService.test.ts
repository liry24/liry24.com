import { IgdbError } from '@liry24/igdb'
import { resetIgdbEmulator, setIgdbEmulator } from '@liry24/igdb/testing'
import { afterEach, expect, test, vi } from 'vitest'

import { queryIgdb, queryIgdbWithSource } from '../server/utils/igdb'

// Transport, tokens, caching, image URLs and emulator selection are `@liry24/igdb`'s own tested
// behavior. These tests feed its emulator synthetic records and failures to cover liry24.com's part.
afterEach(() => {
    resetIgdbEmulator()
    vi.unstubAllEnvs()
})

const unavailable = {
    status: 502,
    statusText: 'IGDB is unavailable. Continue writing or choose a saved game.',
}

test('IGDB records map to game results with cover thumbnails', async () => {
    setIgdbEmulator({
        mode: 'replace',
        data: {
            games: [
                { id: 1, slug: 'cover-game', name: 'Cover Game', cover: 5 },
                { id: 2, slug: 'plain-game', name: 'Plain Game' },
            ],
            covers: [{ id: 5, image_id: 'co123' }],
        },
    })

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
    expect(await queryIgdb({ id: 2 })).toEqual([
        { igdbId: 2, slug: 'plain-game', name: 'Plain Game', cover: null },
    ])
    expect(await queryIgdb({ ids: [1, 2] })).toHaveLength(2)
    expect(await queryIgdb({ slugs: ['cover-game', 'plain-game'] })).toHaveLength(2)
})

test('unsafe slugs fail exact lookups with 502 but are skipped individually during search', async () => {
    setIgdbEmulator({
        mode: 'replace',
        data: {
            games: [
                { id: 1, slug: '../escape', name: 'Unsafe Game' },
                { id: 2, slug: 'safe-game', name: 'Safe Game' },
            ],
        },
        onQuery: ({ query }) => {
            if (query.includes('outage'))
                throw new IgdbError('HTTP_ERROR', 'request', { status: 500 })
        },
    })

    await expect(queryIgdb({ id: 1 })).rejects.toMatchObject(unavailable)
    await expect(queryIgdb({ search: 'outage' })).rejects.toMatchObject(unavailable)
    expect(await queryIgdb({ search: 'Game' })).toEqual([
        { igdbId: 2, slug: 'safe-game', name: 'Safe Game', cover: null },
    ])
})

test('without credentials only synthetic test runtimes fall back to the emulator', async () => {
    vi.stubEnv('LIRY24_TEST_LOCAL', '')
    vi.stubEnv('APP_ENV', 'production')
    await expect(queryIgdb({ search: 'sf6' })).rejects.toMatchObject({ status: 503 })

    vi.stubEnv('APP_ENV', 'test')
    expect(await queryIgdbWithSource({ search: 'sf6' })).toMatchObject({
        source: 'emulator',
        games: expect.arrayContaining([expect.objectContaining({ slug: 'street-fighter-6' })]),
    })
})
