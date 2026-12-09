import type { FileUIPart } from 'ai'

const defaultMaxEdge = 1800
const defaultQuality = 0.85
const defaultMaxTotalBytes = Math.floor(4.5 * 1024 * 1024)

function loadImageElement(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const img = new Image()
        img.onload = () => resolve(img)
        img.onerror = () => reject(new Error('Could not decode image attachment.'))
        img.src = src
    })
}

async function compressImagePart(
    part: FileUIPart,
    maxEdge: number,
    quality: number,
): Promise<FileUIPart> {
    if (
        !part.mediaType?.startsWith('image/') ||
        part.mediaType === 'image/svg+xml' ||
        part.mediaType === 'image/gif' ||
        !part.url.startsWith('data:')
    )
        return part

    try {
        const img = await loadImageElement(part.url)
        const sourceWidth = img.naturalWidth || img.width
        const sourceHeight = img.naturalHeight || img.height
        if (!sourceWidth || !sourceHeight) return part

        const scale = Math.min(1, maxEdge / Math.max(sourceWidth, sourceHeight))
        const targetWidth = Math.max(1, Math.round(sourceWidth * scale))
        const targetHeight = Math.max(1, Math.round(sourceHeight * scale))

        const canvas = document.createElement('canvas')
        canvas.width = targetWidth
        canvas.height = targetHeight
        const context = canvas.getContext('2d')
        if (!context) return part

        context.drawImage(img, 0, 0, targetWidth, targetHeight)

        let nextMediaType = 'image/webp'
        let encoded = canvas.toDataURL(nextMediaType, quality)
        if (!encoded.startsWith('data:image/webp')) {
            nextMediaType = 'image/jpeg'
            encoded = canvas.toDataURL(nextMediaType, quality)
        }

        if (scale === 1 && encoded.length >= part.url.length) return part
        return {
            ...part,
            mediaType: nextMediaType,
            url: encoded,
        }
    } catch {
        return part
    }
}

export async function prepareAssistantFiles(
    parts: ReadonlyArray<FileUIPart>,
    options?: { maxEdge?: number; quality?: number; maxTotalBytes?: number },
): Promise<{ ok: true; files: Array<FileUIPart> } | { ok: false; error: string }> {
    const maxEdge = options?.maxEdge ?? defaultMaxEdge
    const quality = options?.quality ?? defaultQuality
    const maxTotalBytes = options?.maxTotalBytes ?? defaultMaxTotalBytes

    const files = await Promise.all(parts.map((part) => compressImagePart(part, maxEdge, quality)))
    const totalLength = files.reduce((sum, file) => sum + file.url.length, 0)
    if (totalLength > maxTotalBytes) {
        return {
            ok: false,
            error: 'Attached files exceed the upload size limit even after compression. Try fewer or smaller images.',
        }
    }
    return { ok: true, files }
}
