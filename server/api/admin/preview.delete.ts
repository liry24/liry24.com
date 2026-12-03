import content from '#server/content'

export default defineEventHandler(async (event) => {
    await requireAdminSession(event)
    content.preview.disable(event)
    return { active: false }
})
