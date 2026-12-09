import { defineForm } from 'vite-hub/forms'
import { z } from 'zod'

import content from '#server/content'

const socialFormSchema = z.object({
    id: z.string().optional(),
    leaseSession: leaseSessionSchema.optional(),
    data: socialFieldsSchema
        .partial({ slug: true })
        .extend({ order: z.number().finite().optional() }),
})

export default defineForm({
    ...adminFormOptions,
    store: false,
    schema: socialFormSchema,
    onSubmit: adminFormSubmit(async ({ data: { id, leaseSession, data } }) => {
        const saved = await saveEntryDraft(content.collection('socials'), {
            id,
            data,
            key: 'slug',
            session: leaseSession,
            fields: (slug, order) => ({ ...data, slug, order }),
            label: data.label,
            allowGeneratedKey: socialSlug,
            conflictMessage: 'A social link with this slug already exists.',
        })
        return Response.json({ id: saved.id }, { status: 201 })
    }),
})
