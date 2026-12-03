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
        .enum(['posts/', 'works/', 'arts/', 'games/', 'uploads/'])
        .optional()
        .describe('Optional media folder prefix.'),
    limit: z.number().int().min(1).max(50).optional().describe('Maximum media items to return.'),
})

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
                const games = await gameCatalog().list()
                const normalized = query?.toLowerCase()
                const filtered = normalized
                    ? games.filter(
                          (game) =>
                              game.data.name.toLowerCase().includes(normalized) ||
                              game.data.slug.toLowerCase().includes(normalized),
                      )
                    : games
                return {
                    games: filtered.slice(0, limit ?? 20).map((game) => ({
                        id: game.id,
                        igdbId: game.data.igdbId,
                        slug: game.data.slug,
                        name: game.data.name,
                        hasIcon: Boolean(game.data.icon),
                        hasCover: Boolean(game.data.cover),
                    })),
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
                    const result = await queryIgdbWithSource({ search: query })
                    context?.abortSignal?.throwIfAborted()
                    return {
                        source: result.source,
                        games: result.games.slice(0, 10),
                    }
                } catch {
                    context?.abortSignal?.throwIfAborted()
                    return { error: 'IGDB search is unavailable.' }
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
                const [listError, result] = await blob.media.list(
                    prefix
                        ? { prefix, folded: false, limit: resolvedLimit }
                        : { folded: false, limit: resolvedLimit },
                )
                if (listError || !result) return { error: 'Could not list uploaded media.' }

                return {
                    items: result.items
                        .filter(
                            (item) =>
                                !item.pathname.startsWith('_vitehub/') &&
                                !item.pathname.startsWith('.vitehub/'),
                        )
                        .map((item) => ({
                            pathname: item.pathname,
                            contentType: item.contentType,
                            size: item.size,
                            width: item.width,
                            height: item.height,
                            alt: item.alt,
                        })),
                }
            },
        },
    },
})
