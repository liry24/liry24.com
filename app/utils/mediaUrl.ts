export function mediaUrl(reference: MediaReference): string
export function mediaUrl(reference: MediaReference | null | undefined): string | undefined
export function mediaUrl(reference: MediaReference | null | undefined) {
    if (!reference) return undefined

    const { imagesDomain, siteUrl } = useRuntimeConfig().public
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
