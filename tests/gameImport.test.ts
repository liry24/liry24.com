import { drizzle } from 'drizzle-orm/node-sqlite'
import { getStandardContext } from 'vite-hub/runtime'
import { expect, test, vi } from 'vitest'

import importGame from '../server/api/admin/games/index.post'
import database from '../server/databases/default/index'
import { gameCatalog, insertCatalogGame } from '../server/utils/gameCatalog'
import { openTestDatabase } from './helpers/database'

const { queryIgdb, useDatabase } = vi.hoisted(() => ({
    queryIgdb: vi.fn(),
    useDatabase: vi.fn(),
}))
vi.mock('../server/utils/auth.js', () => ({ requireAdminSession: vi.fn() }))
vi.mock('../server/utils/igdb.js', () => ({ queryIgdb }))
vi.mock('vite-hub/database', () => ({
    defineDatabase: (definition: unknown) => definition,
    useDatabase,
}))

test('IGDB import writes a live game immediately and concurrent imports share its ID', async () => {
    const fixture = openTestDatabase()
    const db = drizzle({ client: fixture.sqlite })
    useDatabase.mockReturnValue({ db, schema: database.schema })
    const igdbId = 126_459
    queryIgdb.mockResolvedValue([{ igdbId, slug: 'valorant', name: 'Valorant' }])

    const send = () => {
        const url = new URL('https://example.com/api/admin/games')
        const req = new Request(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ igdbId }),
        })
        return importGame({
            req,
            url,
            res: { headers: new Headers() },
            context: {},
            '~standard': getStandardContext(req),
        })
    }

    try {
        const responses = await Promise.all([send(), send()])
        const expected = {
            id: 'igdb-126459',
            igdbId,
            slug: 'valorant',
            name: 'Valorant',
            cover: null,
        }
        for (const response of responses) expect(response).toEqual(expected)

        expect(await db.select().from(database.schema.gameCatalog)).toEqual([
            {
                id: expected.id,
                igdbId,
                slug: expected.slug,
                data: { igdbId, slug: expected.slug, name: expected.name, order: 0, metrics: [] },
                version: 0,
            },
        ])
        queryIgdb.mockClear()
        expect(await send()).toEqual(expected)
        expect(queryIgdb).not.toHaveBeenCalled()
    } finally {
        fixture.close()
    }
})

test('gameCatalog tracks version across updates/reorders, rejects slug conflicts with 409, and reports missing deletes', async () => {
    const fixture = openTestDatabase()
    const db = drizzle({ client: fixture.sqlite })
    useDatabase.mockReturnValue({ db, schema: database.schema })

    try {
        const catalog = gameCatalog()
        const rev0 = await catalog.revision()

        const first = await insertCatalogGame({
            igdbId: 100,
            slug: 'shared-slug',
            name: 'First Game',
            cover: null,
        })
        expect(first.version).toBe(0)
        const rev1 = await catalog.revision()
        expect(rev1).not.toBe(rev0)

        await expect(
            insertCatalogGame({
                igdbId: 200,
                slug: 'shared-slug',
                name: 'Colliding Game',
                cover: null,
            }),
        ).rejects.toMatchObject({ status: 409 })

        const updated = await catalog.update(first.id, first.version, {
            ...first.data,
            primaryMetric: 'rank',
        })
        expect(updated).toEqual({ id: first.id, version: 1 })
        expect(
            await catalog.update(first.id, first.version, { ...first.data, primaryMetric: 'elo' }),
        ).toBeUndefined()

        const rev2 = await catalog.revision()
        expect(rev2).not.toBe(rev1)

        expect(
            await catalog.reorder([{ id: first.id, order: 0 }], [{ id: first.id, order: 1 }]),
        ).toBe(true)
        const afterReorder = await catalog.get(first.id)
        expect(afterReorder?.version).toBe(2)
        expect(afterReorder?.data.order).toBe(1)

        expect(await catalog.remove('igdb-999999')).toBe(false)
        expect(await catalog.remove(first.id)).toBe(true)
    } finally {
        fixture.close()
    }
})
