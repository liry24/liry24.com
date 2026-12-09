import { contentPreviewCookieName } from 'vite-hub/content'

export default defineEventHandler(async (event) => {
    if (!getCookie(event, contentPreviewCookieName)) {
        event.context.contentPreview = false
        return
    }

    const { default: content } = await import('#server/content')
    event.context.contentPreview = content.preview.active()
})
