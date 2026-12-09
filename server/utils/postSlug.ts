import { and, eq, inArray, sql } from 'drizzle-orm'
import type { ContentDocument, ContentWriteOptions } from 'vite-hub/content'

import content from '#server/content'

const maxPostSlugLength = 48
const maxSlugSuffixAttempts = 50
const reservedSlugs = new Set(['cards', 'new'])

export const isPostSlugAllowed = (slug: string) => !reservedSlugs.has(slug.toLowerCase())

export function fallbackPostSlug(label: string) {
    return fallbackEntrySlug(label, maxPostSlugLength, 'kebab')
}

export function suffixPostSlug(base: string, suffix: number) {
    const ending = `-${suffix}`
    return base.slice(0, maxPostSlugLength - ending.length).replace(/-$/u, '') + ending
}

export function postSlugConflict() {
    return createError({ status: 409, statusText: 'A post with this slug already exists.' })
}

function normalizeSlugs(slugs: ReadonlyArray<string>) {
    const unique = new Set<string>()
    for (const slug of slugs) {
        const normalized = slug.toLowerCase()
        if (normalized) unique.add(normalized)
    }
    return [...unique]
}

export async function findPostSlugOwners(slugs: ReadonlyArray<string>) {
    const unique = normalizeSlugs(slugs)
    if (!unique.length) return new Map<string, string>()

    const { db, schema } = useDatabase('default')
    const lookup =
        unique.length <= 100
            ? unique
            : sql`(SELECT value FROM json_each(${JSON.stringify(unique)}))`
    const claims = await db
        .select()
        .from(schema.postSlugs)
        .where(inArray(schema.postSlugs.slug, lookup))
    return new Map(claims.map(({ slug, postId }) => [slug, postId]))
}

export async function claimPostSlugs(id: string, ...slugs: Array<string>) {
    const { db, schema } = useDatabase('default')
    const table = schema.postSlugs
    const paths = [...new Set([id, ...slugs].map((slug) => slug.toLowerCase()))]
    const claimed = await db.all<{ slug: string }>(sql`
        WITH candidates AS (SELECT value AS slug FROM json_each(${JSON.stringify(paths)}))
        INSERT INTO ${table} (slug, post_id)
        SELECT slug, ${id} FROM candidates
        WHERE NOT EXISTS (
            SELECT 1 FROM ${table}
            JOIN candidates AS candidate ON candidate.slug = ${table.slug}
            WHERE ${table.postId} <> ${id}
        )
        ON CONFLICT (slug) DO UPDATE SET post_id = excluded.post_id
        RETURNING slug
    `)
    return claimed.length === paths.length
}

async function releasePostSlugs(id: string, slugs: ReadonlyArray<string>) {
    const unique = normalizeSlugs(slugs)
    if (!unique.length) return

    const { db, schema } = useDatabase('default')
    await db
        .delete(schema.postSlugs)
        .where(and(eq(schema.postSlugs.postId, id), inArray(schema.postSlugs.slug, unique)))
}

function postPublishAIEnabled() {
    const env = useServerEnv()
    return !import.meta.dev && env.APP_ENV === 'production' && env.LIRY24_POST_PUBLISH_AI === 'true'
}

export async function preparePostSlug(post: ContentDocument<PostData>, session?: string) {
    const posts = content.collection('posts')
    const { db, schema } = useDatabase('default')
    const [drafts, published, existingClaims] = await Promise.all([
        listAllCollectionItems(posts, 'draft'),
        listAllCollectionItems(posts, 'published'),
        db
            .select({ slug: schema.postSlugs.slug })
            .from(schema.postSlugs)
            .where(eq(schema.postSlugs.postId, post.id)),
    ])
    const previouslyClaimed = new Set(existingClaims.map(({ slug }) => slug))
    const newlyClaimed = new Set<string>()
    const recordNewlyClaimed = (...slugs: Array<string>) => {
        for (const raw of [post.id, ...slugs]) {
            const key = raw.toLowerCase()
            if (!previouslyClaimed.has(key)) newlyClaimed.add(key)
        }
    }
    const rollbackNewlyClaimed = async () => {
        if (!newlyClaimed.size) return
        await releasePostSlugs(post.id, [...newlyClaimed]).catch(() => {})
    }

    const occupied = new Set<string>()
    for (const entry of [...drafts, ...published]) {
        if (entry.id === post.id) continue
        occupied.add(entry.id.toLowerCase())
        if (typeof entry.data.slug === 'string') occupied.add(entry.data.slug.toLowerCase())
    }
    const previous = published.find((entry) => entry.id === post.id)
    const baseSlugs = previous ? [previous.data.slug] : []
    if (occupied.has(post.id.toLowerCase()) || !(await claimPostSlugs(post.id, ...baseSlugs)))
        throw postSlugConflict()

    recordNewlyClaimed(...baseSlugs)

    const { generateSlugOnPublish, ...data } = post.data
    let slug = data.slug
    const suggested =
        generateSlugOnPublish && !previous && postPublishAIEnabled()
            ? await suggestEntrySlug(data.plainTitle || data.title, maxPostSlugLength, 'kebab')
            : undefined
    if (suggested) {
        slug = suggested
        let claimed = false
        for (let suffix = 2; suffix <= maxSlugSuffixAttempts + 2; suffix++) {
            if (
                isPostSlugAllowed(slug) &&
                !occupied.has(slug) &&
                (await claimPostSlugs(post.id, slug))
            ) {
                recordNewlyClaimed(slug)
                claimed = true
                break
            }
            if (suffix > maxSlugSuffixAttempts + 1) break
            slug = suffixPostSlug(suggested, suffix)
        }
        if (!claimed) {
            await rollbackNewlyClaimed()
            throw postSlugConflict()
        }
    } else if (occupied.has(slug.toLowerCase()) || !(await claimPostSlugs(post.id, slug))) {
        await rollbackNewlyClaimed()
        throw postSlugConflict()
    } else recordNewlyClaimed(slug)

    if (!generateSlugOnPublish) return post.digest

    const writeOptions: ContentWriteOptions = { ifDigest: post.digest }
    if (session) writeOptions.session = session
    try {
        const saved = await posts.save(
            post.id,
            { data: { ...data, slug }, body: post.body },
            writeOptions,
        )
        return saved.digest
    } catch (error) {
        await rollbackNewlyClaimed()
        throw error
    }
}
