import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'

import type { GameRecordData } from '../../../shared/types/content.js'

export const gameCatalog = sqliteTable('game_catalog', {
    id: text().primaryKey(),
    igdbId: integer('igdb_id').notNull().unique(),
    slug: text().notNull().unique(),
    data: text({ mode: 'json' }).$type<GameRecordData>().notNull(),
    version: integer().notNull().default(0),
})

export const postSlugs = sqliteTable(
    'post_slugs',
    {
        slug: text().primaryKey(),
        postId: text('post_id').notNull(),
    },
    (table) => [index('post_slugs_post_id_idx').on(table.postId)],
)
