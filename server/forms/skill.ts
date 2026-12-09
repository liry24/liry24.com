import { defineForm } from 'vite-hub/forms'
import { z } from 'zod'

import content from '#server/content'

const skillFormSchema = z.object({
    id: z.string().optional(),
    leaseSession: leaseSessionSchema.optional(),
    data: skillFieldsSchema.extend({ order: z.number().finite().optional() }),
})

export default defineForm({
    ...adminFormOptions,
    store: false,
    schema: skillFormSchema,
    onSubmit: adminFormSubmit(async ({ data: { id, leaseSession, data } }) => {
        const savedId = await saveUnkeyedEntryDraft(content.collection('skills'), {
            id,
            order: data.order,
            session: leaseSession,
            fields: (order) => ({ ...data, order }),
        })
        return Response.json({ id: savedId }, { status: 201 })
    }),
})
