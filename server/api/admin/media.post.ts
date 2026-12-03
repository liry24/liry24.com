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
    const formData = await event.req.formData()
    const fileEntry = formData.get('file')
    if (!fileEntry || typeof fileEntry === 'string')
        throw createError({ status: 400, statusText: 'Image file is required' })

    const rawFolder = String(formData.get('folder') ?? getQuery(event).folder ?? 'uploads')
    const folder = allowedFolders.has(rawFolder) ? rawFolder : 'uploads'

    if (folder === 'art-depths' && fileEntry.type !== 'image/png') {
        throw createError({
            status: 400,
            statusText: 'Depth maps must be uploaded as PNG.',
        })
    }

    const extension = mimeExtensions.get(fileEntry.type)
    if (!extension) {
        throw createError({
            status: 400,
            statusText: 'Unsupported image format. Use PNG, JPEG, WebP, AVIF, or GIF.',
        })
    }

    const sizeLimit = folder === 'art-depths' ? maxDepthBytes : maxFileBytes
    if (fileEntry.size <= 0 || fileEntry.size > sizeLimit) {
        throw createError({
            status: 400,
            statusText:
                folder === 'art-depths'
                    ? 'Depth map must be between 1 byte and 2 MB.'
                    : 'Image must be between 1 byte and 10 MB.',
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

    const bytes = new Uint8Array(await fileEntry.arrayBuffer())
    const [putError, stored] = await blob.media.put(pathname, bytes, {
        contentType: fileEntry.type,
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
        contentType: stored.contentType || fileEntry.type,
        size: stored.size ?? bytes.byteLength,
    }
})
