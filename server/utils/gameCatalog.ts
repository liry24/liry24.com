import { and, eq, inArray, sql } from 'drizzle-orm'

function catalogLookupValues<T extends string | number>(values: ReadonlyArray<T>) {
    const unique = [...new Set(values)]
    // D1 limits each statement to 100 bound parameters.
    return unique.length <= 100
        ? unique
        : sql`(SELECT value FROM json_each(${JSON.stringify(unique)}))`
}

export function gameCatalog() {
    const { db, schema } = useDatabase('default')
    const table = schema.gameCatalog
    const selection = { id: table.id, data: table.data }
    const versionedSelection = { id: table.id, data: table.data, version: table.version }

    return {
        list: () => db.select(selection).from(table),
        async listOrdered() {
            const items = await db.select(selection).from(table)
            return items.sort(
                (a, b) => (a.data.order ?? 0) - (b.data.order ?? 0) || a.id.localeCompare(b.id),
            )
        },
        async search(query: string | undefined, limit: number) {
            const normalized = query?.trim().toLowerCase()
            const escaped = normalized
                ? `%${normalized
                      .replaceAll('\\', String.raw`\\`)
                      .replaceAll('%', String.raw`\%`)
                      .replaceAll('_', String.raw`\_`)}%`
                : undefined
            const orderClause = sql`coalesce(cast(json_extract(${table.data}, '$.order') AS integer), 0)`
            const rows = escaped
                ? await db
                      .select(selection)
                      .from(table)
                      .where(
                          sql`lower(coalesce(json_extract(${table.data}, '$.name'), '')) LIKE ${escaped} ESCAPE '\' OR lower(${table.slug}) LIKE ${escaped} ESCAPE '\'`,
                      )
                      .orderBy(orderClause, table.id)
                      .limit(limit + 1)
                : await db
                      .select(selection)
                      .from(table)
                      .orderBy(orderClause, table.id)
                      .limit(limit + 1)
            return {
                items: rows.slice(0, limit),
                hasMore: rows.length > limit,
            }
        },
        async revision(): Promise<string> {
            const row = await db.get<{ rev: string }>(sql`
                SELECT count(*) || ':' || coalesce(sum(${table.igdbId}), 0) || ':' || coalesce(sum(${table.version}), 0) AS rev
                FROM ${table}
            `)
            return row?.rev ?? '0:0:0'
        },
        async reorder(
            expected: Array<{ id: string; order: number }>,
            changes: Array<{ id: string; order: number }>,
        ) {
            // Check the complete order and patch just the order field in the same statement.
            const result = await db.all<{ id: string }>(sql`
                WITH expected AS (
                    SELECT value ->> 'id' AS id, value ->> 'order' AS rank
                    FROM json_each(${JSON.stringify(expected)})
                ), changes AS (
                    SELECT value ->> 'id' AS id, value ->> 'order' AS rank
                    FROM json_each(${JSON.stringify(changes)})
                )
                UPDATE ${table}
                SET data = json_set(data, '$.order', (SELECT rank FROM changes WHERE changes.id = ${table.id})),
                    version = version + 1
                WHERE ${table.id} IN (SELECT id FROM changes)
                    AND (SELECT count(*) FROM ${table}) = (SELECT count(*) FROM expected)
                    AND NOT EXISTS (
                        SELECT 1 FROM expected
                        LEFT JOIN ${table} AS current ON current.id = expected.id
                        WHERE current.id IS NULL
                            OR coalesce(json_extract(current.data, '$.order'), 0) <> expected.rank
                    )
                RETURNING id
            `)
            return result.length === changes.length
        },
        async get(id: string) {
            return await db.select(versionedSelection).from(table).where(eq(table.id, id)).get()
        },
        async byIgdbId(igdbId: number) {
            return await db
                .select(versionedSelection)
                .from(table)
                .where(eq(table.igdbId, igdbId))
                .get()
        },
        async byIgdbIds(igdbIds: ReadonlyArray<number>) {
            if (!igdbIds.length) return []
            return await db
                .select(selection)
                .from(table)
                .where(inArray(table.igdbId, catalogLookupValues(igdbIds)))
        },
        async bySlug(slug: string) {
            return await db.select(versionedSelection).from(table).where(eq(table.slug, slug)).get()
        },
        async byIds(ids: ReadonlyArray<string>) {
            if (!ids.length) return []
            return await db
                .select(selection)
                .from(table)
                .where(inArray(table.id, catalogLookupValues(ids)))
        },
        async bySlugs(slugs: ReadonlyArray<string>) {
            if (!slugs.length) return []
            return await db
                .select(selection)
                .from(table)
                .where(inArray(table.slug, catalogLookupValues(slugs)))
        },
        async existingIds(ids: ReadonlyArray<string>): Promise<Set<string>> {
            if (!ids.length) return new Set()
            const rows = await db
                .select({ id: table.id })
                .from(table)
                .where(inArray(table.id, catalogLookupValues(ids)))
            return new Set(rows.map(({ id }) => id))
        },
        async nextOrder() {
            const row = await db.get<{ nextOrder: number }>(sql`
                SELECT coalesce(max(cast(json_extract(${table.data}, '$.order') AS integer)), -1) + 1 AS nextOrder
                FROM ${table}
            `)
            return row?.nextOrder ?? 0
        },
        async insert(id: string, data: GameRecordData) {
            return await db
                .insert(table)
                .values({ id, igdbId: data.igdbId, slug: data.slug, data })
                .onConflictDoNothing()
                .returning(versionedSelection)
                .get()
        },
        async update(id: string, expectedVersion: number, data: GameRecordData) {
            return await db
                .update(table)
                .set({ data, version: sql`${table.version} + 1` })
                .where(and(eq(table.id, id), eq(table.version, expectedVersion)))
                .returning({ id: table.id, version: table.version })
                .get()
        },
        async remove(id: string): Promise<boolean> {
            const deleted = await db
                .delete(table)
                .where(eq(table.id, id))
                .returning({ id: table.id })
                .get()
            return Boolean(deleted)
        },
    }
}

export function gameMentionDataBySlug(
    games: ReadonlyArray<GameCatalogItem>,
): Record<string, GameMentionData> {
    return Object.fromEntries(
        games.map(({ data: { slug, name, icon, cover } }) => [slug, { slug, name, icon, cover }]),
    )
}

export function catalogGameId(igdbId: number): string {
    return `igdb-${igdbId}`
}

export async function resolveRemoteCatalogGame(
    query: { id: number } | { slug: string },
): Promise<GameSearchResult> {
    const remoteGames = await queryIgdb(query)
    const matched =
        'id' in query
            ? remoteGames.find((entry) => entry.igdbId === query.id)
            : remoteGames.find((entry) => entry.slug === query.slug)
    if (!matched) throw createError({ status: 404, statusText: 'Game not found in IGDB' })

    return matched
}

export async function insertCatalogGame(
    game: GameSearchResult,
    overrides?: {
        primaryMetric?: string
        metrics?: GameRecordData['metrics']
    },
) {
    const games = gameCatalog()
    const id = catalogGameId(game.igdbId)
    const order = await games.nextOrder()
    const parsed = gameFieldsSchema.parse({
        igdbId: game.igdbId,
        slug: game.slug,
        name: game.name,
        cover: game.cover ?? undefined,
        order,
        primaryMetric: overrides?.primaryMetric || undefined,
        metrics: overrides?.metrics ?? [],
    })
    const saved = (await games.insert(id, parsed)) ?? (await games.byIgdbId(game.igdbId))
    if (!saved) {
        const slugConflict = await games.bySlug(game.slug)
        throw createError({
            status: 409,
            statusText: slugConflict
                ? `Game slug "${game.slug}" is already used by another game.`
                : 'The game changed. Reload and try again.',
        })
    }

    return saved
}

export function hasGameConfigDiff(previous: GameRecordData, next: GameRecordData): boolean {
    return (
        (previous.primaryMetric ?? undefined) !== (next.primaryMetric ?? undefined) ||
        JSON.stringify(previous.metrics) !== JSON.stringify(next.metrics)
    )
}
