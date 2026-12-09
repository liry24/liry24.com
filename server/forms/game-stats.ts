import { defineForm } from 'vite-hub/forms'
import { z } from 'zod'

import content from '#server/content'

const gameStatsGameConfigSchema = z.object({
    igdbId: z.number().int().positive(),
    primaryMetric: z.string().optional(),
    metrics: z.array(gameMetricSchema).max(30),
})

const gameStatsFormSchema = z.object({
    id: z.string().optional(),
    leaseSession: leaseSessionSchema.optional(),
    data: gameStatsFieldsSchema
        .partial({ game: true, periodKey: true })
        .extend({ order: z.number().int().optional() }),
    gameConfig: gameStatsGameConfigSchema.optional(),
})

export default defineForm({
    ...adminFormOptions,
    store: false,
    schema: gameStatsFormSchema,
    onSubmit: adminFormSubmit(async ({ data: { id, leaseSession, data, gameConfig } }) => {
        let resolvedGameId: string
        let nextGameData: GameRecordData | undefined
        let existing: (GameCatalogItem & { version: number }) | undefined
        let remoteGame: GameSearchResult | undefined
        let updatedExistingVersion: number | undefined

        const games = gameCatalog()

        if (gameConfig) {
            existing = await games.byIgdbId(gameConfig.igdbId)
            if (existing && data.game && data.game !== existing.id)
                throw createError({ status: 400, statusText: 'Game identity does not match.' })

            if (existing) {
                resolvedGameId = existing.id
                nextGameData = {
                    ...existing.data,
                    primaryMetric: gameConfig.primaryMetric || undefined,
                    metrics: gameConfig.metrics,
                }
            } else {
                remoteGame = await resolveRemoteCatalogGame({ id: gameConfig.igdbId })
                resolvedGameId = catalogGameId(remoteGame.igdbId)
                if (data.game && data.game !== resolvedGameId)
                    throw createError({ status: 400, statusText: 'Game identity does not match.' })

                nextGameData = gameFieldsSchema.parse({
                    igdbId: remoteGame.igdbId,
                    slug: remoteGame.slug,
                    name: remoteGame.name,
                    cover: remoteGame.cover ?? undefined,
                    order: 0,
                    primaryMetric: gameConfig.primaryMetric || undefined,
                    metrics: gameConfig.metrics,
                })
            }

            await validateGameMetrics({
                gameId: existing?.id,
                metrics: nextGameData.metrics,
                primaryMetric: nextGameData.primaryMetric,
                previousMetrics: existing?.data.metrics,
                ignoreDraftStatId: id?.trim() || undefined,
            })
        } else {
            const gameId = data.game?.trim()
            if (!gameId) throw createError({ status: 400, statusText: 'Choose a valid game.' })
            resolvedGameId = gameId
        }

        const saved = await saveEntryDraft(content.collection('gameStats'), {
            id,
            data,
            key: 'periodKey',
            session: leaseSession,
            fields: (periodKey, order) => ({
                ...data,
                game: resolvedGameId,
                periodKey,
                order,
            }),
            label: data.period,
            idPrefix: `${resolvedGameId}-`,
            sameScope: (entry) => entry.game === resolvedGameId,
            conflictMessage: 'A stat period with this game and periodKey already exists.',
            validate: async (docId, entry, _previous, getEntries) =>
                await validateGameStatsSave({
                    id: docId,
                    data: entry,
                    game: nextGameData,
                    existing: await getEntries(),
                }),
            async beforeSave() {
                if (!gameConfig || !nextGameData) return

                if (existing) {
                    if (!hasGameConfigDiff(existing.data, nextGameData)) return

                    const updated = await games.update(existing.id, existing.version, nextGameData)
                    if (!updated) {
                        throw createError({
                            status: 409,
                            statusText: 'The game changed. Reload and try again.',
                        })
                    }
                    updatedExistingVersion = updated.version
                    return
                }
                if (!remoteGame)
                    throw createError({ status: 404, statusText: 'Game not found in IGDB' })

                const inserted = await insertCatalogGame(remoteGame, {
                    primaryMetric: nextGameData.primaryMetric,
                    metrics: nextGameData.metrics,
                })
                if (hasGameConfigDiff(inserted.data, nextGameData)) {
                    const merged: GameRecordData = {
                        ...inserted.data,
                        primaryMetric: nextGameData.primaryMetric,
                        metrics: nextGameData.metrics,
                    }
                    if (
                        inserted.data.metrics.length > 0 ||
                        !(await games.update(inserted.id, inserted.version, merged))
                    ) {
                        throw createError({
                            status: 409,
                            statusText: 'The game changed. Reload and try again.',
                        })
                    }
                }
            },
            async onSaveError() {
                if (updatedExistingVersion !== undefined && existing) {
                    await games
                        .update(existing.id, updatedExistingVersion, existing.data)
                        .catch(() => {})
                }
            },
        })

        return Response.json(
            gameConfig ? { id: saved.id, gameId: resolvedGameId } : { id: saved.id },
            { status: 201 },
        )
    }),
})
