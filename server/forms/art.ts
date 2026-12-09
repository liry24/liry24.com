import { defineForm } from 'vite-hub/forms'
import { z } from 'zod'

import content from '#server/content'

const artFormSchema = z.object({
    id: z.string().optional(),
    leaseSession: leaseSessionSchema.optional(),
    data: artFieldsSchema.partial({ slug: true }).extend({ order: z.number().finite().optional() }),
})

export default defineForm({
    ...adminFormOptions,
    store: false,
    schema: artFormSchema,
    onSubmit: adminFormSubmit(async ({ data: { id, leaseSession, data } }) => {
        const saved = await saveEntryDraft(content.collection('arts'), {
            id,
            data,
            key: 'slug',
            session: leaseSession,
            fields: (slug, order) => ({ ...data, slug, order }),
            label: data.title,
        })
        return Response.json({ id: saved.id }, { status: 201 })
    }),
})
