export const HOME_ART_SHOWCASE_INTERVAL_MS = 5000
export const HOME_ART_SHOWCASE_WIDTHS = [480, 768, 1080, 1440] as const
export const HOME_ART_SHOWCASE_MAX_HEIGHT = 2048
export const HOME_ART_SHOWCASE_SIZES = '(max-width: 1023px) 100vw, min(44vw, 736px)'

export type ShowcaseImageModifiers = {
    width: number
    height: number
    fit: 'scale-down'
    format: 'webp'
    quality: number
}

export interface ResolvedShowcaseImage {
    src: string
    srcset?: string
    sizes?: string
}

function isSameOriginUrl(url: string, requestOrigin: string): boolean {
    if (url.startsWith('/') && !url.startsWith('//')) return true
    try {
        return new URL(url).origin === requestOrigin
    } catch {
        return false
    }
}

export interface ShowcaseMediaConfig {
    imagesDomain: string
    siteUrl: string
}

export function resolveSameOriginShowcaseImage(
    reference: MediaReference,
    resolveImage: (src: string, modifiers: ShowcaseImageModifiers) => string,
    requestOrigin: string,
    mediaConfig?: ShowcaseMediaConfig,
): ResolvedShowcaseImage {
    const raw = mediaUrl(reference, mediaConfig)
    const candidates: Array<{ width: number; url: string }> = []
    const seenUrls = new Set<string>()

    for (const width of HOME_ART_SHOWCASE_WIDTHS) {
        const url = resolveImage(raw, {
            width,
            height: HOME_ART_SHOWCASE_MAX_HEIGHT,
            fit: 'scale-down',
            format: 'webp',
            quality: 80,
        })
        if (!url || !isSameOriginUrl(url, requestOrigin) || seenUrls.has(url)) continue
        seenUrls.add(url)
        candidates.push({ width, url })
    }

    if (candidates.length === 0) return { src: sameOriginMediaUrl(reference) }

    if (candidates.length === 1) {
        const only = candidates[0]
        return { src: only ? only.url : sameOriginMediaUrl(reference) }
    }

    const fallback = candidates.find((candidate) => candidate.width === 1080) ?? candidates.at(-1)
    return {
        src: fallback ? fallback.url : sameOriginMediaUrl(reference),
        srcset: candidates.map(({ width, url }) => `${url} ${width}w`).join(', '),
        sizes: HOME_ART_SHOWCASE_SIZES,
    }
}
