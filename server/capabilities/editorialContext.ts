import { defineCapability } from 'vite-hub/agent'
import { z } from 'zod'

const savedGamesInput = z.object({
    query: z
        .string()
        .trim()
        .max(80)
        .optional()
        .describe('Optional filter matched against saved game names and slugs.'),
    limit: z.number().int().min(1).max(50).optional().describe('Maximum saved games to return.'),
})

const searchIgdbInput = z.object({
    query: z.string().trim().min(1).max(80).describe('Game title or slug to search on IGDB.'),
})

const uploadedMediaInput = z.object({
    prefix: z
        .enum(['posts/', 'works/', 'art-depths/', 'games/', 'uploads/'])
        .optional()
        .describe('Optional media folder prefix. Omit to list root art images and all folders.'),
    limit: z.number().int().min(1).max(50).optional().describe('Maximum media items to return.'),
})

function isInternalMediaPath(pathname: string): boolean {
    return (
        pathname.startsWith('_vitehub/') ||
        pathname.startsWith('.vitehub/') ||
        pathname === '.keep' ||
        pathname.endsWith('/.keep')
    )
}

function errorStatus(error: unknown): number | undefined {
    if (!error || typeof error !== 'object') return undefined
    if ('status' in error && typeof error.status === 'number') return error.status
    if ('statusCode' in error && typeof error.statusCode === 'number') return error.statusCode
    return undefined
}

export const editorialContext = defineCapability({
    id: 'editorial-context',
    tools: {
        listSavedGames: {
            name: 'listSavedGames',
            title: 'Listed saved games',
            icon: 'i-lucide-gamepad-2',
            description:
                'List games already saved in the site catalog so posts and stats can reference existing slugs.',
            inputSchema: savedGamesInput,
            async execute({ query, limit }: z.infer<typeof savedGamesInput>) {
                try {
                    const { items, hasMore } = await gameCatalog().search(query, limit ?? 20)
                    return {
                        games: items.map((game) => ({
                            id: game.id,
                            igdbId: game.data.igdbId,
                            slug: game.data.slug,
                            name: game.data.name,
                            hasIcon: Boolean(game.data.icon),
                            hasCover: Boolean(game.data.cover),
                        })),
                        hasMore,
                    }
                } catch {
                    return { error: 'Could not list saved games.' }
                }
            },
        },
        searchIgdbGames: {
            name: 'searchIgdbGames',
            title: 'Searched IGDB games',
            icon: 'i-lucide-search',
            description: 'Search IGDB for games to mention or reference in posts and game stats.',
            inputSchema: searchIgdbInput,
            async execute(
                { query }: z.infer<typeof searchIgdbInput>,
                context?: { abortSignal?: AbortSignal },
            ) {
                try {
                    const result = await queryIgdbWithSource(
                        { search: query },
                        { signal: context?.abortSignal },
                    )
                    context?.abortSignal?.throwIfAborted()
                    return {
                        source: result.source,
                        games: result.games.slice(0, 10),
                    }
                } catch (error) {
                    context?.abortSignal?.throwIfAborted()
                    return errorStatus(error) === 503
                        ? {
                              error: 'IGDB search is not configured. Use listSavedGames for saved games.',
                          }
                        : { error: 'IGDB search is temporarily unavailable.' }
                }
            },
        },
        listUploadedMedia: {
            name: 'listUploadedMedia',
            title: 'Listed uploaded media',
            icon: 'i-lucide-images',
            description: 'List uploaded images from media storage for covers, works, and posts.',
            inputSchema: uploadedMediaInput,
            async execute({ prefix, limit }: z.infer<typeof uploadedMediaInput>) {
                const resolvedLimit = limit ?? 20
                const pageLimit = Math.min(100, Math.max(resolvedLimit * 2, 40))
                const collected: Array<{
                    pathname: string
                    contentType: string
                    size: number
                    width?: number
                    height?: number
                    alt?: string
                }> = []

                let cursor: string | undefined
                let hasMore = false
                for (let page = 0; page < 10 && collected.length < resolvedLimit; page += 1) {
                    const [listError, result] = await blob.media.list({
                        folded: false,
                        limit: pageLimit,
                        prefix,
                        cursor,
                    })
                    if (listError || !result) return { error: 'Could not list uploaded media.' }

                    for (const item of result.items) {
                        if (isInternalMediaPath(item.pathname)) continue
                        collected.push({
                            pathname: item.pathname,
                            contentType: item.contentType,
                            size: item.size,
                            width: item.width,
                            height: item.height,
                            alt: item.alt,
                        })
                        if (collected.length > resolvedLimit) break
                    }

                    hasMore = result.cursor !== null
                    cursor = result.cursor ?? undefined
                    if (!cursor) break
                }

                return {
                    items: collected.slice(0, resolvedLimit),
                    hasMore: collected.length > resolvedLimit || hasMore,
                }
            },
        },
    },
})
