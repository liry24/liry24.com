export const HOME_ART_SHOWCASE_INTERVAL_MS = 5000
// Capped at 2048px to match img-auto-parallax's MAX_COLOUR_SIDE: larger sources are downscaled before WebGL upload.
export const HOME_ART_SHOWCASE_WIDTHS = [480, 768, 1080, 1440, 2048] as const
export const HOME_ART_SHOWCASE_MAX_HEIGHT = 2048
/**
 * Rendered width of an `object-cover` slide, assuming landscape artwork up to 16:9.
 * The slot is portrait on phones and desktop, so landscape art fills the slot height and
 * overflows its width; describing only the slot width makes browsers pick an upscaled candidate.
 * Derived from HomeArtShowcase.vue (page gutters ignored, so slightly generous):
 * - < 640px: `aspect-4/5 max-h-120` → height min(125vw, 480px) × 16/9
 * - 640–1023px: `aspect-16/10 max-h-112` → max(width, min(62.5vw, 448px) × 16/9)
 * - ≥ 1024px: `w-[46%]` of `max-w-560` × `h-dvh` → max(min(46vw, 1031px), 100vh × 16/9)
 */
export const HOME_ART_SHOWCASE_SIZES =
    '(max-width: 639px) min(223vw, 854px), (max-width: 1023px) max(100vw, min(112vw, 797px)), max(min(46vw, 1031px), 178vh)'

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

export type ShowcaseSlideLoadState = 'loading' | 'loaded' | 'error'

export interface ShowcaseAutoRotateInput {
    slideCount: number
    slideLoadState: ShowcaseSlideLoadState
    hovered: boolean
    focused: boolean
    documentHidden: boolean
    reducedMotion: boolean
}

export interface ShowcaseTimerStep {
    elapsedMs: number
    progress: number
    shouldAdvance: boolean
}

/** Determine whether the showcase should auto-advance on the current frame. */
export function canAutoRotateShowcase(input: ShowcaseAutoRotateInput): boolean {
    return (
        input.slideCount > 1 &&
        input.slideLoadState !== 'loading' &&
        !input.hovered &&
        !input.focused &&
        !input.documentHidden &&
        !input.reducedMotion
    )
}

/** Advance showcase elapsed time and compute normalized progress for the current interval. */
export function advanceShowcaseTimer(
    elapsedMs: number,
    deltaMs: number,
    intervalMs = HOME_ART_SHOWCASE_INTERVAL_MS,
): ShowcaseTimerStep {
    if (!Number.isFinite(intervalMs) || intervalMs <= 0)
        return { elapsedMs: 0, progress: 0, shouldAdvance: false }
    const safeElapsed = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0
    const safeDelta = Number.isFinite(deltaMs) ? Math.max(0, deltaMs) : 0
    const nextElapsed = safeElapsed + safeDelta
    if (nextElapsed >= intervalMs) return { elapsedMs: 0, progress: 0, shouldAdvance: true }
    return {
        elapsedMs: nextElapsed,
        progress: Math.min(1, nextElapsed / intervalMs),
        shouldAdvance: false,
    }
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
