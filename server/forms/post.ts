import { defineForm } from 'vite-hub/forms'
import { z } from 'zod'

import content from '#server/content'

const postFormSchema = z.object({
    id: z.string().optional(),
    leaseSession: leaseSessionSchema.optional(),
    data: postFieldsSchema.omit({ generateSlugOnPublish: true }).partial({ slug: true }),
    body: z.string(),
    mentionedGames: z
        .array(
            z.object({
                slug: z.string().regex(gameSlugPattern),
                igdbId: z.number().int().positive(),
            }),
        )
        .max(100)
        .optional(),
})

function generatedSlugCandidates(base: string, maxSuffix = 50) {
    const candidates = [base]
    for (let suffix = 2; suffix <= maxSuffix + 1; suffix++)
        candidates.push(suffixPostSlug(base, suffix))
    return candidates
}

export default defineForm({
    schema: postFormSchema,
    authorize: authorizeAdminForm,
    honeypot: false,
    rateLimit: false,
    store: false,
    maxBytes: 262_144,
    onSubmit: async (submission) => {
        try {
            const { id, leaseSession, data, body, mentionedGames } = submission.data
            const posts = content.collection('posts')
            const games = await resolvePostGames(data.title, body, mentionedGames)
            const isCreate = !id?.trim()
            let preloadedOwners: Map<string, string> | undefined
            if (isCreate && data.slug === undefined) {
                const candidates = generatedSlugCandidates(fallbackPostSlug(games.plainTitle))
                const [owners, published] = await Promise.all([
                    findPostSlugOwners(candidates),
                    listAllCollectionItems(posts, 'published'),
                ])
                for (const post of published) {
                    for (const path of [post.id, post.data.slug]) {
                        const key = path.toLowerCase()
                        if (!owners.has(key)) owners.set(key, post.id)
                    }
                }
                preloadedOwners = owners
            }

            const saved = await saveEntryDraft(posts, {
                id,
                data,
                body,
                session: leaseSession,
                key: 'slug',
                label: games.plainTitle,
                generateKey: fallbackPostSlug,
                suffixGeneratedKey: suffixPostSlug,
                allowGeneratedKey: (slug) => isPostSlugAllowed(slug) && !preloadedOwners?.has(slug),
                fields: (slug, order, previous) => ({
                    ...data,
                    plainTitle: games.plainTitle,
                    gameMentions: games.gameMentions,
                    slug,
                    generateSlugOnPublish:
                        data.slug === undefined
                            ? (previous?.generateSlugOnPublish ?? (previous ? undefined : true))
                            : undefined,
                    order,
                    authorUserId:
                        previous?.authorUserId ?? submission.user?.id ?? data.authorUserId,
                }),
                async validate(docId, entry, previous) {
                    if (entry.slug === previous?.slug) return
                    if (!isPostSlugAllowed(entry.slug) || !isPostSlugAllowed(docId)) {
                        throw createError({
                            status: 400,
                            statusText: 'Choose a different post slug.',
                        })
                    }
                    const paths = [docId.toLowerCase(), entry.slug.toLowerCase()]
                    let owners = preloadedOwners
                    if (!owners) {
                        const [claimed, published] = await Promise.all([
                            findPostSlugOwners(paths),
                            listAllCollectionItems(posts, 'published'),
                        ])
                        for (const post of published) {
                            for (const path of [post.id, post.data.slug]) {
                                const key = path.toLowerCase()
                                if (!claimed.has(key)) claimed.set(key, post.id)
                            }
                        }
                        owners = claimed
                    }
                    if (
                        paths.some(
                            (path) => owners.has(path) && (!previous || owners.get(path) !== docId),
                        )
                    )
                        throw postSlugConflict()

                    if (data.slug === undefined) return

                    const entries = await listAllCollectionItems(posts, 'draft')
                    if (
                        entries.some(
                            (post) =>
                                post.id !== docId &&
                                [post.id, post.data.slug].some(
                                    (path) =>
                                        typeof path === 'string' &&
                                        paths.includes(path.toLowerCase()),
                                ),
                        )
                    )
                        throw postSlugConflict()
                },
                beforeSave: () => games.persistMissingGames(),
            })
            return Response.json(saved, { status: 201 })
        } catch (error) {
            return handleFormDomainError(error)
        }
    },
})
