import content from '#server/content'

export default defineEventHandler((event) => {
    event.context.contentPreview = content.preview.active()
})
