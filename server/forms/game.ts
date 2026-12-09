import { defineForm } from 'vite-hub/forms'
import { z } from 'zod'

const gameFormSchema = z.object({
    id: z.string().min(1),
    data: gameFieldsSchema.extend({ order: z.number().finite().optional() }),
})

export default defineForm({
    ...adminFormOptions,
    store: false,
    schema: gameFormSchema,
    onSubmit: adminFormSubmit(async ({ data: submission }) => {
        const { id } = submission
        const games = gameCatalog()
        const existing = await games.get(id)
        if (!existing) throw createError({ status: 404, statusText: 'Game not found.' })

        const data = {
            ...submission.data,
            order: submission.data.order ?? existing.data.order ?? 0,
        }
        await validateGameSave({ id, data, previous: existing.data })
        if (!(await games.update(id, existing.version, data))) {
            throw createError({
                status: 409,
                statusText: 'The game changed. Reload and try again.',
            })
        }
        return Response.json({ id })
    }),
})
