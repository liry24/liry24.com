export interface MediaUrlRuntimeConfig {
    imagesDomain: string
    siteUrl: string
}

const stripTrailingSlashes = (value: string) => value.replace(/\/+$/, '')

export function mediaUrl(reference: MediaReference, config?: MediaUrlRuntimeConfig): string
export function mediaUrl(
    reference: MediaReference | null | undefined,
    config?: MediaUrlRuntimeConfig,
): string | undefined
export function mediaUrl(
    reference: MediaReference | null | undefined,
    config?: MediaUrlRuntimeConfig,
) {
    if (!reference) return undefined

    const { imagesDomain, siteUrl } = config ?? useRuntimeConfig().public
    const normalizedImagesDomain = stripTrailingSlashes(String(imagesDomain ?? ''))
    const normalizedSiteUrl = stripTrailingSlashes(String(siteUrl ?? ''))
    const path = sameOriginMediaUrl(reference)
    return normalizedImagesDomain && normalizedImagesDomain !== normalizedSiteUrl
        ? `${normalizedImagesDomain}/${path.slice('/media/'.length)}`
        : path
}

export function sameOriginMediaUrl(reference: MediaReference): string
export function sameOriginMediaUrl(reference: MediaReference | null | undefined): string | undefined
export function sameOriginMediaUrl(reference: MediaReference | null | undefined) {
    if (!reference) return undefined

    const path = reference.pathname.replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/')
    return `/media/${path}`
}
