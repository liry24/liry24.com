import { getStandardContext } from 'vite-hub/runtime'

const AVATAR_REGEX = /^\/avatar\.(png|jpg|jpeg|webp)$/i
const UPSTREAM_TIMEOUT_MS = 10_000
const AVATAR_CACHE_CONTROL = 'public, max-age=86400, stale-while-revalidate=604800'

const formatToWsrv = new Map<string, string>([
    ['jpeg', 'jpg'],
    ['jpg', 'jpg'],
    ['png', 'png'],
    ['webp', 'webp'],
])

function getEdgeCache(): Cache | undefined {
    const cacheStorage = globalThis.caches as (CacheStorage & { default?: Cache }) | undefined
    return cacheStorage?.default
}

export default defineEventHandler(async (event) => {
    const match = event.url.pathname.match(AVATAR_REGEX)
    const output = match?.[1] ? formatToWsrv.get(match[1].toLowerCase()) : undefined
    if (!output) return

    if (!['GET', 'HEAD'].includes(event.req.method))
        throw createError({ status: 405, statusText: 'Method Not Allowed' })

    const clientKey =
        event.req.headers.get('cf-connecting-ip') || getRequestIP(event) || 'anonymous'
    await requireRateLimit(event.req, 'avatar', { limit: 60, window: '60s', key: clientKey })

    const query = getQuery(event)
    const rawSize =
        typeof query.size === 'string'
            ? query.size
            : typeof query.s === 'string'
              ? query.s
              : undefined
    const size = parseAvatarSize(rawSize)
    if (!size) throw createError({ status: 400, statusText: 'Bad Request' })

    const edgeCache = getEdgeCache()
    const cacheKey = new Request(new URL(`/avatar.${output}?size=${size}`, event.url.origin), {
        method: 'GET',
    })
    if (edgeCache) {
        const cached = await edgeCache.match(cacheKey)
        if (cached) {
            return event.req.method === 'HEAD'
                ? new Response(null, { status: cached.status, headers: cached.headers })
                : cached
        }
    }

    const params = new URLSearchParams({
        url: 'https://images.liry24.com/avatar.png',
        w: String(size),
        h: String(size),
        fit: 'inside',
        output,
    })

    let upstream: Response
    try {
        upstream = await fetch(`https://wsrv.nl/?${params}&we`, {
            redirect: 'error',
            signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
        })
    } catch {
        throw createError({ status: 502, statusText: 'Upstream avatar service unavailable' })
    }

    const contentType = upstream.headers.get('Content-Type') ?? ''
    if (!upstream.ok || !contentType.toLowerCase().startsWith('image/')) {
        await upstream.body?.cancel().catch(() => undefined)
        throw createError({
            status: upstream.status >= 500 || upstream.ok ? 502 : upstream.status,
            statusText: 'Invalid avatar upstream response',
        })
    }

    const response = new Response(upstream.body, {
        status: 200,
        headers: {
            'Content-Type': contentType,
            'Cache-Control': AVATAR_CACHE_CONTROL,
            'X-Content-Type-Options': 'nosniff',
        },
    })

    if (edgeCache) {
        const toCache = response.clone()
        getStandardContext(event.req).waitUntil?.(
            edgeCache.put(cacheKey, toCache).catch(() => undefined),
        )
    }

    return event.req.method === 'HEAD'
        ? new Response(null, { status: response.status, headers: response.headers })
        : response
})
