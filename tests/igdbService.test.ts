import { afterEach, beforeEach, expect, test, vi } from 'vitest'

const TOKEN_URL = 'https://id.twitch.tv/oauth2/token'
const GAMES_URL = 'https://api.igdb.com/v4/games'

const { kvEntries } = vi.hoisted(() => ({ kvEntries: new Map<string, unknown>() }))

// Server Env as `igdbEnv()` declares it, read from the stubbed process env on each call.
vi.mock('vite-hub/env', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useServerEnv: () => ({
        igdb: {
            clientId: process.env.IGDB_CLIENT_ID || undefined,
            clientSecret: process.env.IGDB_CLIENT_SECRET || undefined,
        },
    }),
}))

// A KV store shared by every module instance, like Workers KV across isolates.
vi.mock('vite-hub/kv', () => ({
    kv: {
        get: async (key: string) => [undefined, kvEntries.get(key) ?? null] as const,
        set: async (key: string, value: unknown) => {
            kvEntries.set(key, value)
            return [undefined] as const
        },
        delete: async (key: string) => {
            kvEntries.delete(key)
            return [undefined] as const
        },
    },
}))

beforeEach(() => {
    vi.resetModules()
    kvEntries.clear()
    vi.stubEnv('IGDB_CLIENT_ID', 'synthetic-client')
    vi.stubEnv('IGDB_CLIENT_SECRET', 'synthetic-secret')
})
afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
})

const tokenRequests = (fetch: { mock: { calls: Array<Array<unknown>> } }) =>
    fetch.mock.calls.filter(([url]) => url === TOKEN_URL)

test('IGDB keeps exact identity, validates images and caches OAuth credentials without exposing them', async () => {
    const fetch = vi
        .fn()
        .mockResolvedValueOnce(Response.json({ access_token: 'synthetic-token', expires_in: 3600 }))
        .mockImplementation(async () =>
            Response.json([
                {
                    id: 1,
                    slug: 'exact-igdb-slug',
                    name: 'Exact Game',
                    cover: { image_id: 'co123' },
                },
            ]),
        )
    vi.stubGlobal('fetch', fetch)
    const { queryIgdb } = await import('../server/utils/igdb')
    expect(await queryIgdb({ search: 'a"; where id = 2;' })).toEqual([
        {
            igdbId: 1,
            slug: 'exact-igdb-slug',
            name: 'Exact Game',
            cover: 'https://images.igdb.com/igdb/image/upload/t_thumb/co123.jpg',
        },
    ])
    await queryIgdb({ id: 1 })
    await queryIgdb({ slug: 'exact-igdb-slug' })
    expect(fetch).toHaveBeenCalledTimes(4)
    expect(fetch.mock.calls[1]![1].body).toContain(String.raw`search "a\"; where id = 2;";`)
    expect(fetch.mock.calls[2]![1].body).toMatch(/\bwhere\s+id\s*=\s*1\s*;/)
    expect(fetch.mock.calls[3]![1].body).toMatch(/\bwhere\s+slug\s*=\s*"exact-igdb-slug"\s*;/)
})

test('Twitch tokens are shared across isolates through vite-hub/kv without storing credentials', async () => {
    const fetch = vi.fn(async (url: string, _init?: RequestInit) =>
        url === TOKEN_URL
            ? Response.json({ access_token: 'shared-token', expires_in: 3600 })
            : Response.json([]),
    )
    vi.stubGlobal('fetch', fetch)
    await (await import('../server/utils/igdb')).queryIgdb({ search: 'first' })

    // A new isolate starts with an empty in-memory cache but reads the token from KV.
    vi.resetModules()
    await (await import('../server/utils/igdb')).queryIgdb({ search: 'second' })

    expect(tokenRequests(fetch)).toHaveLength(1)
    const apiCalls = fetch.mock.calls.filter(([url]) => url === GAMES_URL)
    expect(apiCalls).toHaveLength(2)
    expect(new Headers(apiCalls[1]![1]?.headers).get('authorization')).toBe('Bearer shared-token')
    expect([...kvEntries.keys()]).toEqual([expect.stringMatching(/^igdb-token:/)])
    const stored = JSON.stringify([...kvEntries])
    expect(stored).not.toContain('synthetic-client')
    expect(stored).not.toContain('synthetic-secret')
})

test('unavailable credentials, malformed results and network failures return safe errors', async () => {
    const fetch = vi
        .fn()
        .mockResolvedValueOnce(Response.json({ access_token: 'synthetic-token', expires_in: 3600 }))
        .mockResolvedValueOnce(Response.json([{ id: 1, slug: '../bad', name: 'Unsafe' }]))
        .mockRejectedValue(Error('SENSITIVE_REMOTE_DETAIL'))
    vi.stubGlobal('fetch', fetch)
    const { queryIgdb } = await import('../server/utils/igdb')
    await expect(queryIgdb({ search: 'game' })).rejects.toMatchObject({
        status: 502,
        message: expect.not.stringContaining('SENSITIVE_REMOTE_DETAIL'),
    })
    await expect(queryIgdb({ search: 'game' })).rejects.toMatchObject({
        status: 502,
        message: expect.not.stringContaining('SENSITIVE_REMOTE_DETAIL'),
    })
    vi.stubEnv('IGDB_CLIENT_SECRET', '')
    await expect(queryIgdb({ search: 'game' })).rejects.toMatchObject({ status: 503 })
})

test('credential rotation recreates the IGDB client instead of reusing its cached token', async () => {
    const fetch = vi.fn(async (url: string) =>
        url === TOKEN_URL
            ? Response.json({ access_token: 'synthetic-token', expires_in: 3600 })
            : Response.json([]),
    )
    vi.stubGlobal('fetch', fetch)
    const { queryIgdb } = await import('../server/utils/igdb')
    await queryIgdb({ search: 'first' })
    vi.stubEnv('IGDB_CLIENT_SECRET', 'synthetic-rotated-secret')
    await queryIgdb({ search: 'second' })
    expect(tokenRequests(fetch)).toHaveLength(2)
})

test('Cloudflare Workers redirect: error workaround uses manual mode and blocks 3xx responses', async () => {
    const cancelSpy = vi.fn(async () => undefined)
    let shouldRedirectApi = false
    const fetch = vi.fn(async (url: string, init?: RequestInit) => {
        if (init?.redirect === 'error')
            throw new TypeError('Invalid redirect value, must be one of "follow" or "manual"')

        if (url === TOKEN_URL)
            return Response.json({ access_token: 'synthetic-token', expires_in: 3600 })

        if (shouldRedirectApi)
            return new Response(new ReadableStream({ cancel: cancelSpy }), { status: 302 })

        return Response.json([{ id: 42, slug: 'zelda', name: 'Zelda' }])
    })
    vi.stubGlobal('fetch', fetch)
    const { queryIgdb } = await import('../server/utils/igdb')

    expect(await queryIgdb({ search: 'zelda' })).toEqual([
        { igdbId: 42, slug: 'zelda', name: 'Zelda', cover: null },
    ])

    shouldRedirectApi = true
    await expect(queryIgdb({ search: 'zelda' })).rejects.toMatchObject({ status: 502 })
    expect(cancelSpy).toHaveBeenCalledTimes(1)
})

test('an unsettled auth request never poisons subsequent queries across isolated requests', async () => {
    let call = 0
    const fetch = vi.fn((url: string) => {
        call++
        if (call === 1 && url === TOKEN_URL) return new Promise<Response>(() => {})

        if (url === TOKEN_URL)
            return Promise.resolve(Response.json({ access_token: 'fresh-token', expires_in: 3600 }))

        return Promise.resolve(Response.json([{ id: 7, slug: 'zelda', name: 'Zelda' }]))
    })
    vi.stubGlobal('fetch', fetch)
    const { queryIgdb } = await import('../server/utils/igdb')

    void queryIgdb({ search: 'aborted' }).catch(() => undefined)

    expect(await queryIgdb({ search: 'zelda' })).toEqual([
        { igdbId: 7, slug: 'zelda', name: 'Zelda', cover: null },
    ])
    expect(tokenRequests(fetch)).toHaveLength(2)
})

test('cached token returning 401 refreshes once and retries the IGDB request', async () => {
    let tokenCount = 0
    let expireCachedToken = false
    const fetch = vi.fn(async (url: string, init?: RequestInit) => {
        if (url === TOKEN_URL) {
            tokenCount++
            return Response.json({ access_token: `token-${tokenCount}`, expires_in: 3600 })
        }
        const auth = new Headers(init?.headers).get('authorization')
        if (expireCachedToken && auth === 'Bearer token-1')
            return new Response('Unauthorized', { status: 401 })

        return Response.json([{ id: 9, slug: 'valorant', name: 'Valorant' }])
    })
    vi.stubGlobal('fetch', fetch)
    const { queryIgdb } = await import('../server/utils/igdb')

    await expect(queryIgdb({ search: 'first' })).resolves.toEqual([
        { igdbId: 9, slug: 'valorant', name: 'Valorant', cover: null },
    ])

    expireCachedToken = true
    await expect(queryIgdb({ search: 'second' })).resolves.toEqual([
        { igdbId: 9, slug: 'valorant', name: 'Valorant', cover: null },
    ])
    expect(tokenCount).toBe(2)
    expect(fetch.mock.calls.filter(([url]) => url === GAMES_URL)).toHaveLength(3)
})

test('emulator never activates in production, and serves fixture queries without fetch in test mode', async () => {
    const fetch = vi.fn(() => Promise.reject(new Error('Network must not be called')))
    vi.stubGlobal('fetch', fetch)
    vi.stubEnv('IGDB_CLIENT_ID', '')
    vi.stubEnv('IGDB_CLIENT_SECRET', '')
    vi.stubEnv('APP_ENV', 'production')
    vi.stubEnv('LIRY24_IGDB_EMULATOR', 'true')

    const prod = await import('../server/utils/igdb')
    expect(prod.isIgdbEmulatorEnabled()).toBe(false)
    await expect(prod.queryIgdb({ search: 'sf6' })).rejects.toMatchObject({ status: 503 })
    expect(fetch).not.toHaveBeenCalled()

    vi.resetModules()
    vi.stubEnv('APP_ENV', 'test')
    vi.stubEnv('LIRY24_IGDB_EMULATOR', 'true')
    const testEnv = await import('../server/utils/igdb')
    expect(testEnv.isIgdbEmulatorEnabled()).toBe(true)

    const searchResult = await testEnv.queryIgdbWithSource({ search: 'sf6' })
    expect(searchResult.source).toBe('emulator')
    expect(searchResult.games).toEqual(
        expect.arrayContaining([
            expect.objectContaining({
                igdbId: 191_692,
                slug: 'street-fighter-6',
                name: 'Street Fighter 6',
            }),
        ]),
    )
    expect(await testEnv.queryIgdb({ slug: 'vrchat' })).toEqual([
        { igdbId: 27_789, slug: 'vrchat', name: 'VRChat', cover: null },
    ])
    expect(fetch).not.toHaveBeenCalled()
})
