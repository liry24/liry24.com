export interface MediaUrlRuntimeConfig {
    imagesDomain: string
    siteUrl: string
}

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
    const path = sameOriginMediaUrl(reference)
    return imagesDomain && imagesDomain !== siteUrl
        ? `${String(imagesDomain).replace(/\/$/, '')}/${path.slice('/media/'.length)}`
        : path
}

export function sameOriginMediaUrl(reference: MediaReference): string
export function sameOriginMediaUrl(reference: MediaReference | null | undefined): string | undefined
export function sameOriginMediaUrl(reference: MediaReference | null | undefined) {
    if (!reference) return undefined

    const path = reference.pathname.split('/').map(encodeURIComponent).join('/')
    return `/media/${path}`
}
