import { defineForm } from 'vite-hub/forms'
import { z } from 'zod'

import content from '#server/content'

const careerFormSchema = z.object({
    id: z.string().optional(),
    leaseSession: leaseSessionSchema.optional(),
    data: careerFieldsSchema.extend({ order: z.number().finite().optional() }),
})

export default defineForm({
    ...adminFormOptions,
    store: false,
    schema: careerFormSchema,
    onSubmit: adminFormSubmit(async ({ data: { id, leaseSession, data } }) => {
        const savedId = await saveUnkeyedEntryDraft(content.collection('careers'), {
            id,
            order: data.order,
            session: leaseSession,
            fields: (order) => ({ ...data, order }),
        })
        return Response.json({ id: savedId }, { status: 201 })
    }),
})
