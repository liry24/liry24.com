import { expect, test } from 'vitest'

test('groupGameStatPeriods groups periods by game ID and handles empty inputs', () => {
    expect(groupGameStatPeriods(null)).toEqual([])
    expect(groupGameStatPeriods(undefined)).toEqual([])
    expect(groupGameStatPeriods({ items: [], total: 0, games: [] })).toEqual([])

    const grouped = groupGameStatPeriods({
        total: 3,
        games: [
            { id: 'igdb-1', data: { name: 'VALORANT', slug: 'valorant' } },
            { id: 'igdb-2', data: { name: 'Apex Legends', slug: 'apex' } },
        ],
        items: [
            {
                id: 'p1',
                data: { game: 'igdb-1', periodKey: 'ep8', period: 'Ep 8', order: 0, values: [] },
            },
            {
                id: 'p2',
                data: { game: 'igdb-other', periodKey: 's1', period: 'S1', order: 0, values: [] },
            },
            {
                id: 'p3',
                data: { game: 'igdb-1', periodKey: 'ep9', period: 'Ep 9', order: 1, values: [] },
            },
        ],
    })

    expect(grouped).toEqual([
        {
            id: 'igdb-1',
            data: { name: 'VALORANT', slug: 'valorant' },
            periods: [
                { game: 'igdb-1', periodKey: 'ep8', period: 'Ep 8', order: 0, values: [] },
                { game: 'igdb-1', periodKey: 'ep9', period: 'Ep 9', order: 1, values: [] },
            ],
        },
        {
            id: 'igdb-2',
            data: { name: 'Apex Legends', slug: 'apex' },
            periods: [],
        },
    ])
})
