import type { RequestEvent } from 'nuxt/server'
import type { ContentRef } from 'vite-hub/content'

import content from '#server/content'

type PublishedPost = Awaited<ReturnType<typeof listAllCollectionItems<PostData>>>[number]

interface PublishedPostsSnapshot {
    revision: string | null
    items: Array<PublishedPost>
    bySlug: Map<string, PublishedPost>
    byId: Map<string, PublishedPost>
    cards: Map<string, Promise<PostCard>>
}

interface SnapshotCache<T> {
    current?: { revision: string; pending: Promise<T> }
}

const postsCache: SnapshotCache<PublishedPostsSnapshot> = {}
const socialsCache: SnapshotCache<{ revision: string; bySlug: Map<string, string> }> = {}
const parsedPosts = new Map<string, ReturnType<typeof parsePostContent>>()

export function isContentPreviewActive(): boolean {
    return content.preview.active()
}

export function getContentReadRef(): ContentRef {
    return isContentPreviewActive() ? 'draft' : 'published'
}

export function getPublishedRevision() {
    return content.head(getContentReadRef())
}

async function readPublishedSnapshot<T>(
    cache: SnapshotCache<T>,
    load: (revision: string, pinnedRevision?: string) => Promise<T>,
): Promise<T | undefined> {
    if (isContentPreviewActive()) {
        const revision = await getPublishedRevision()
        return revision === null ? undefined : load(revision, undefined)
    }

    const revision = await getPublishedRevision()
    if (revision === null) {
        cache.current = undefined
        return
    }
    if (cache.current?.revision === revision) return cache.current.pending

    const entry = { revision, pending: load(revision, revision) }
    cache.current = entry
    try {
        return await entry.pending
    } catch (error) {
        if (cache.current === entry) cache.current = undefined
        throw error
    }
}

export async function getPublishedPostsSnapshot(): Promise<PublishedPostsSnapshot> {
    const ref = getContentReadRef()
    const snapshot = await readPublishedSnapshot(postsCache, async (revision, pinnedRevision) => {
        const items = await listAllCollectionItems(content.collection('posts'), ref, pinnedRevision)
        const bySlug = new Map<string, PublishedPost>()
        const byId = new Map<string, PublishedPost>()
        for (const item of items) {
            if (!bySlug.has(item.data.slug)) bySlug.set(item.data.slug, item)
            byId.set(item.id, item)
        }
        return { revision, items, bySlug, byId, cards: new Map() }
    })
    return (
        snapshot ?? {
            revision: null,
            items: [],
            bySlug: new Map(),
            byId: new Map(),
            cards: new Map(),
        }
    )
}

export async function getPublishedSocialsMap(): Promise<Map<string, string>> {
    const ref = getContentReadRef()
    const snapshot = await readPublishedSnapshot(socialsCache, async (revision, pinnedRevision) => {
        const items = await listAllCollectionItems(
            content.collection('socials'),
            ref,
            pinnedRevision,
        )
        const bySlug = new Map<string, string>()
        for (const { data } of items) if (!bySlug.has(data.slug)) bySlug.set(data.slug, data.href)
        return { revision, bySlug }
    })
    return snapshot?.bySlug ?? new Map()
}

export function getParsedPostContent(digest: string | undefined, body: string) {
    if (digest === undefined) return parsePostContent(body)

    const cached = parsedPosts.get(digest)
    if (cached) {
        parsedPosts.delete(digest)
        parsedPosts.set(digest, cached)
        return cached
    }

    const pending = parsePostContent(body).catch((error: unknown) => {
        if (parsedPosts.get(digest) === pending) parsedPosts.delete(digest)
        throw error
    })
    parsedPosts.set(digest, pending)
    if (parsedPosts.size > 200) {
        const oldest = parsedPosts.keys().next().value
        if (oldest !== undefined) parsedPosts.delete(oldest)
    }
    return pending
}

type PublicCacheEvent = {
    req: Pick<RequestEvent['req'], 'headers'>
    res: Pick<RequestEvent['res'], 'headers' | 'status'>
}

export function applyPublicCacheHeaders(
    event: PublicCacheEvent,
    etagSeed: string,
    maxAge = 0,
    sMaxAge = 60,
    swr = 300,
): boolean {
    if (isContentPreviewActive()) {
        event.res.headers.set('Cache-Control', 'private, no-store')
        event.res.headers.delete('ETag')
        return false
    }

    const tag = `"${etagSeed}"`
    event.res.headers.set(
        'Cache-Control',
        `public, max-age=${maxAge}, s-maxage=${sMaxAge}, stale-while-revalidate=${swr}`,
    )
    event.res.headers.set('ETag', `W/${tag}`)

    const ifNoneMatch = event.req.headers.get('If-None-Match')
    if (
        ifNoneMatch?.trim() !== '*' &&
        !ifNoneMatch?.split(',').some((entry) => entry.trim().replace(/^W\//u, '') === tag)
    )
        return false

    event.res.status = 304
    return true
}

export function notModifiedResponse(event: Pick<PublicCacheEvent, 'res'>): Response {
    return new Response(null, { status: 304, headers: new Headers(event.res.headers) })
}
