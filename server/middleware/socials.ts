const SOCIALS_MEMORY_TTL_MS = 30_000
const STATIC_ASSET_EXTENSION = /\.[a-z0-9]{1,8}$/iu

let cachedSocials: { expiresAt: number; map: Map<string, string> } | undefined

async function resolveSocialsMap(): Promise<Map<string, string>> {
    if (isContentPreviewActive()) return await getPublishedSocialsMap()

    const now = Date.now()
    if (cachedSocials && now < cachedSocials.expiresAt) return cachedSocials.map

    const map = await getPublishedSocialsMap()
    cachedSocials = { expiresAt: now + SOCIALS_MEMORY_TTL_MS, map }
    return map
}

export default defineEventHandler(async (event) => {
    if (!['GET', 'HEAD'].includes(event.req.method)) return

    const path = event.url.pathname
    const rawSegment = path.slice(1)
    if (!rawSegment || rawSegment.includes('/') || STATIC_ASSET_EXTENSION.test(rawSegment)) return

    let slug: string
    try {
        slug = decodeURIComponent(rawSegment)
    } catch {
        return
    }
    if (!socialSlug(slug)) return

    const target = (await resolveSocialsMap()).get(slug)
    if (!target) return

    event.res.headers.set(
        'Cache-Control',
        isContentPreviewActive() ? 'private, no-store' : 'public, max-age=300, s-maxage=300',
    )
    return sendRedirect(event, target, 302)
})
