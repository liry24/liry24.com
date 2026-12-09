import { z } from 'zod'

const importPayloadSchema = z.object({
    igdbId: z.number().int().positive(),
})

export default defineEventHandler(async (event) => {
    await requireAdminSession(event)
    const input = await readValidatedJsonBody(event, importPayloadSchema, {
        requireJsonContentType: true,
        invalidStatusText: 'Choose an IGDB game',
    })

    const existing = await gameCatalog().byIgdbId(input.igdbId)
    if (existing) {
        const { igdbId, slug, name, cover } = existing.data
        return {
            id: existing.id,
            igdbId,
            slug,
            name,
            cover: cover ?? null,
        }
    }

    const remoteGame = await resolveRemoteCatalogGame({ id: input.igdbId })
    const saved = await insertCatalogGame(remoteGame)
    const { igdbId, slug, name, cover } = saved.data
    return { id: saved.id, igdbId, slug, name, cover: cover ?? null }
})
