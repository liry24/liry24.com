import { cms } from 'vite-hub/cms'
import { defineContent, image, optional, seo } from 'vite-hub/content'
import { documents } from 'vite-hub/content/collections'

export const content = defineContent({
    extends: [cms, { database: 'default', blob: 'default' }],
    route: false,
    access: 'public',
    authorize: ({ user }) => isAdminUser(user),
    markdown: {
        preset: false,
        plugins: postMarkdownPlugins,
    },
    seo: {
        rss: {
            title: 'Liry24',
            description: 'Liry24 posts.',
            limit: 30,
        },
        markdown: true,
        llms: {
            title: 'Liry24',
            description: 'Liry24 portfolio, artwork, and posts.',
        },
        mcp: {
            name: 'liry24.com',
        },
    },
    collections: {
        posts: documents({
            path: 'content/posts/**/*.md',
            url: ({ data }) => `/posts/${encodeURIComponent(data.slug)}`,
            components: {
                ...postComarkComponentInfo,
                'game-mention': {
                    kind: 'inline',
                    label: 'Game mention',
                    description: 'Inline reference to a game in the catalog.',
                    props: {
                        slug: { type: 'string' },
                    },
                },
            },
            markdown: async (page) => {
                const catalogGames = page.data.gameMentions?.length
                    ? await gameCatalog().byIds(page.data.gameMentions)
                    : []
                const namesBySlug = new Map(
                    catalogGames.map((game) => [game.data.slug, game.data.name]),
                )
                const heading =
                    page.data.plainTitle?.trim() ||
                    expandGameMentionsInText(page.title ?? page.data.title, namesBySlug)
                const body = expandGameMentionsInMarkdown(page.body, namesBySlug).trim()
                const description = page.description?.trim()
                return [
                    `# ${heading}`,
                    ...(description ? [`> ${description}`] : []),
                    ...(body ? [body] : []),
                ].join('\n\n')
            },
            fields: {
                ...postFieldsSchema.shape,
                cover: optional(image()),
                seo: seo({ image: image() }),
            },
        }),
        works: documents({
            path: 'content/works/**/*.json',
            fields: {
                ...workFieldsSchema.shape,
                image: optional(image()),
            },
        }),
        arts: documents({
            path: 'content/arts/**/*.json',
            fields: artFieldsSchema.shape,
        }),
        careers: documents({
            path: 'content/careers/**/*.json',
            titleField: 'company',
            fields: careerFieldsSchema.shape,
        }),
        skills: documents({
            path: 'content/skills/**/*.json',
            fields: skillFieldsSchema.shape,
        }),
        gameStats: documents({
            path: 'content/game-stats/**/*.json',
            titleField: 'period',
            fields: gameStatsFieldsSchema.shape,
        }),
        socials: documents({
            path: 'content/socials/**/*.json',
            titleField: 'label',
            fields: socialFieldsSchema.shape,
        }),
    },
})

export default content
