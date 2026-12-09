import { afterEach, expect, test, vi } from 'vitest'

const { previewActive, head, list } = vi.hoisted(() => ({
    previewActive: vi.fn(() => false),
    head: vi.fn(async () => 'rev-1'),
    list: vi.fn(
        async (): Promise<{
            items: Array<unknown>
            nextCursor: string | null
            revision: string
        }> => ({ items: [], nextCursor: null, revision: 'rev-1' }),
    ),
}))

vi.mock('#server/content', () => ({
    default: {
        preview: { active: previewActive },
        head,
        collection: () => ({ list }),
    },
}))

import {
    applyPublicCacheHeaders,
    getPublishedPostsSnapshot,
    notModifiedResponse,
} from '../server/utils/publishedSnapshot'

afterEach(() => {
    vi.clearAllMocks()
    previewActive.mockReturnValue(false)
})

function mockEvent(ifNoneMatch?: string) {
    const headers = new Headers()
    if (ifNoneMatch) headers.set('If-None-Match', ifNoneMatch)
    return {
        req: new Request('https://example.com/api/posts/cards', { headers }),
        res: { status: 200, headers: new Headers() },
    }
}

test('applyPublicCacheHeaders emits public SWR headers and returns 304 on matching ETag', () => {
    const first = mockEvent()
    expect(applyPublicCacheHeaders(first, 'seed-1')).toBe(false)
    expect(first.res.headers.get('Cache-Control')).toBe(
        'public, max-age=0, s-maxage=60, stale-while-revalidate=300',
    )
    expect(first.res.headers.get('ETag')).toBe('W/"seed-1"')

    const conditional = mockEvent('W/"seed-1"')
    expect(applyPublicCacheHeaders(conditional, 'seed-1')).toBe(true)
    const response = notModifiedResponse(conditional)
    expect(response.status).toBe(304)
    expect(response.headers.get('ETag')).toBe('W/"seed-1"')
})

test('preview mode disables public caching, strips ETag, and never pollutes the published snapshot cache', async () => {
    previewActive.mockReturnValue(true)
    const event = mockEvent('*')
    event.res.headers.set('ETag', 'W/"stale"')

    expect(applyPublicCacheHeaders(event, 'seed-preview')).toBe(false)
    expect(event.res.headers.get('Cache-Control')).toBe('private, no-store')
    expect(event.res.headers.get('ETag')).toBeNull()

    head.mockResolvedValueOnce('draft-rev')
    list.mockResolvedValueOnce({
        items: [
            {
                id: 'draft-only',
                url: '/posts/draft-only',
                updatedAt: '2026-01-01T00:00:00Z',
                data: { slug: 'draft-only', title: 'Draft Only', gameMentions: [], order: 0 },
            },
        ],
        nextCursor: null,
        revision: 'draft-rev',
    })
    const previewSnapshot = await getPublishedPostsSnapshot()
    expect(previewSnapshot.items.map((item) => item.id)).toEqual(['draft-only'])

    previewActive.mockReturnValue(false)
    head.mockResolvedValueOnce('published-rev')
    list.mockResolvedValueOnce({
        items: [],
        nextCursor: null,
        revision: 'published-rev',
    })
    const publicSnapshot = await getPublishedPostsSnapshot()
    expect(publicSnapshot.revision).toBe('published-rev')
    expect(publicSnapshot.items).toEqual([])
})
