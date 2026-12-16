import { probeImage } from 'vite-hub/blob/media'

const mimeExtensions = new Map<string, string>([
    ['image/png', 'png'],
    ['image/jpeg', 'jpg'],
    ['image/webp', 'webp'],
    ['image/avif', 'avif'],
    ['image/gif', 'gif'],
])

const allowedFolders = new Set(['posts', 'works', 'arts', 'art-depths', 'games', 'uploads'])
const maxFileBytes = 10 * 1024 * 1024
const maxDepthBytes = 2 * 1024 * 1024

export default defineEventHandler(async (event): Promise<MediaReference> => {
    const session = await requireAdminSession(event)
    await requireRateLimit(event.req, 'adminMediaUpload', {
        limit: 60,
        window: '60s',
        key: session.user.id,
    })

    const contentType = event.req.headers.get('content-type')?.toLowerCase() ?? ''
    if (!contentType.startsWith('multipart/form-data')) {
        throw createError({
            status: 415,
            statusText: 'Multipart form data is required.',
        })
    }

    let formData: FormData
    try {
        formData = await event.req.formData()
    } catch (error) {
        throw createError({
            status: 400,
            statusText: 'Invalid multipart form data.',
            cause: error,
        })
    }

    const fileEntry = formData.get('file')
    if (!fileEntry || typeof fileEntry === 'string')
        throw createError({ status: 400, statusText: 'Image file is required' })

    const rawFolderEntry = formData.get('folder')
    const rawFolderValue =
        typeof rawFolderEntry === 'string'
            ? rawFolderEntry
            : typeof getQuery(event).folder === 'string'
              ? String(getQuery(event).folder)
              : ''
    const folder = rawFolderValue.trim() || 'uploads'
    if (!allowedFolders.has(folder)) {
        throw createError({
            status: 400,
            statusText: 'Invalid upload folder.',
        })
    }

    const sizeLimit = folder === 'art-depths' ? maxDepthBytes : maxFileBytes
    const bytes = new Uint8Array(await fileEntry.arrayBuffer())
    if (bytes.byteLength <= 0 || bytes.byteLength > sizeLimit) {
        throw createError({
            status: 400,
            statusText:
                folder === 'art-depths'
                    ? 'Depth map must be between 1 byte and 2 MB.'
                    : 'Image must be between 1 byte and 10 MB.',
        })
    }

    const probed = probeImage(bytes)
    const detectedType = probed?.contentType
    const extension = detectedType ? mimeExtensions.get(detectedType) : undefined
    if (!detectedType || !extension) {
        throw createError({
            status: 400,
            statusText: 'Unsupported image format. Use PNG, JPEG, WebP, AVIF, or GIF.',
        })
    }

    const declaredType = fileEntry.type.trim().toLowerCase()
    if (
        folder === 'art-depths' &&
        (detectedType !== 'image/png' || (declaredType && declaredType !== 'image/png'))
    ) {
        throw createError({
            status: 400,
            statusText: 'Depth maps must be uploaded as PNG.',
        })
    }

    if (
        declaredType &&
        declaredType !== 'application/octet-stream' &&
        declaredType !== detectedType
    ) {
        throw createError({
            status: 400,
            statusText: 'Image file content does not match its declared MIME type.',
        })
    }

    const baseName = fileEntry.name
        .replace(/\.[^.]+$/u, '')
        .toLowerCase()
        .replaceAll(/[^a-z0-9_-]+/gu, '-')
        .replaceAll(/^-+|-+$/gu, '')
        .slice(0, 48)
    const suffix = crypto.randomUUID()
    const pathname =
        folder === 'arts'
            ? `${baseName || 'image'}-${suffix}.${extension}`
            : folder === 'art-depths'
              ? `art-depths/${baseName || 'depth'}-${suffix}.png`
              : `${folder}/${suffix}-${baseName || 'image'}.${extension}`

    const [putError, stored] = await blob.media.put(pathname, bytes, {
        contentType: detectedType,
    })
    if (putError || !stored) {
        throw createError({
            status: 500,
            statusText: 'Could not upload image.',
            cause: putError,
        })
    }

    return {
        pathname: stored.pathname,
        contentType: stored.contentType || detectedType,
        size: stored.size ?? bytes.byteLength,
    }
})
