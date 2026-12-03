import type { DepthModelSpec } from 'img-auto-parallax/internal'
import type { env, InferenceSession, Tensor } from 'onnxruntime-web'

interface OrtWasmModule {
    env: typeof env
    InferenceSession: typeof InferenceSession
    Tensor: typeof Tensor
}

function isFloat32Array(value: unknown): value is Float32Array {
    return Object.prototype.toString.call(value) === '[object Float32Array]'
}
type Canvas2d = {
    context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
    toPngBlob: () => Promise<Blob>
}

let ortPromise: Promise<OrtWasmModule> | undefined
const sessionCache = new Map<string, Promise<InferenceSession>>()

async function loadOrtWasm(): Promise<OrtWasmModule> {
    ortPromise ??= import('onnxruntime-web/wasm').then((ort) => {
        // Cross-origin isolation is not enabled on this site, so stay single-threaded without a proxy worker.
        ort.env.wasm.numThreads = 1
        ort.env.wasm.proxy = false
        return ort
    })
    return await ortPromise
}

async function getDepthSession(model: DepthModelSpec): Promise<InferenceSession> {
    const key = String(model.url)
    let pending = sessionCache.get(key)
    if (!pending) {
        pending = (async () => {
            const [ort, response] = await Promise.all([loadOrtWasm(), fetch(key)])
            if (!response.ok)
                throw new Error(`Could not load depth model (HTTP ${response.status}).`)

            const modelBytes = new Uint8Array(await response.arrayBuffer())
            return await ort.InferenceSession.create(modelBytes, {
                executionProviders: ['wasm'],
                logSeverityLevel: 3,
            })
        })()
        sessionCache.set(key, pending)
        pending.catch(() => {
            if (sessionCache.get(key) === pending) sessionCache.delete(key)
        })
    }
    return await pending
}

async function decodeBitmap(source: File | string): Promise<ImageBitmap> {
    if (typeof source !== 'string') return await createImageBitmap(source)

    const response = await fetch(source, { credentials: 'same-origin' })
    if (!response.ok) throw new Error(`Could not fetch source image (HTTP ${response.status}).`)

    return await createImageBitmap(await response.blob())
}

function create2dCanvas(width: number, height: number, willReadFrequently = false): Canvas2d {
    if (typeof OffscreenCanvas !== 'undefined') {
        const canvas = new OffscreenCanvas(width, height)
        const context = canvas.getContext('2d', { willReadFrequently })
        if (!context) throw new Error('2D canvas context is unavailable.')
        return {
            context,
            toPngBlob: () => canvas.convertToBlob({ type: 'image/png' }),
        }
    }

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d', { willReadFrequently })
    if (!context) throw new Error('2D canvas context is unavailable.')
    return {
        context,
        toPngBlob: () =>
            new Promise<Blob>((resolve, reject) => {
                canvas.toBlob((blob) => {
                    if (blob) resolve(blob)
                    else reject(new Error('Could not encode depth map PNG.'))
                }, 'image/png')
            }),
    }
}

function drawResizedRgba(bitmap: ImageBitmap, width: number, height: number): Uint8ClampedArray {
    const { context } = create2dCanvas(width, height, true)
    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = 'high'
    context.drawImage(bitmap, 0, 0, width, height)
    return context.getImageData(0, 0, width, height).data
}

async function encodeRgbaPng(
    rgba: Uint8ClampedArray,
    width: number,
    height: number,
): Promise<Blob> {
    const { context, toPngBlob } = create2dCanvas(width, height)
    const imageData = context.createImageData(width, height)
    imageData.data.set(rgba)
    context.putImageData(imageData, 0, 0)
    return await toPngBlob()
}

export async function generateArtDepthFile(
    source: File | string,
    options?: { resolution?: number; levels?: number; baseName?: string },
): Promise<{ file: File; width: number; height: number }> {
    const [
        { DEFAULT_MODEL, inferenceSize, nearnessToRgba, normalizeDepth, resolveModel, rgbaToNchw },
        ort,
    ] = await Promise.all([import('img-auto-parallax/internal'), loadOrtWasm()])

    const model = resolveModel(DEFAULT_MODEL, true)
    const bitmap = await decodeBitmap(source)
    let inputTensor: Tensor | undefined
    let outputs: Record<string, Tensor> | undefined

    try {
        const [width, height] = inferenceSize(
            model,
            bitmap.width,
            bitmap.height,
            options?.resolution ?? 518,
        )
        const rgba = drawResizedRgba(bitmap, width, height)
        const nchw = rgbaToNchw(rgba, width, height, model.normalization)
        const session = await getDepthSession(model)

        inputTensor = new ort.Tensor('float32', nchw, [1, 3, height, width])
        outputs = await session.run({ [model.inputName]: inputTensor })

        const output = outputs[model.outputName]
        const rawData = output?.data
        if (!output || !isFloat32Array(rawData))
            throw new Error(`Model output "${model.outputName}" is missing or invalid.`)

        const outW = output.dims.at(-1)
        const outH = output.dims.at(-2)
        if (!outW || !outH) throw new Error('Model output dimensions are invalid.')

        const nearness = normalizeDepth(rawData, model.output)
        const depthRgba = nearnessToRgba(nearness, options?.levels ?? 128)
        const pngBlob = await encodeRgbaPng(depthRgba, outW, outH)

        const rawName =
            options?.baseName ??
            (typeof source === 'string'
                ? (source.split('/').pop()?.split('?')[0] ?? 'artwork')
                : source.name)
        const stem = rawName.replace(/\.[^.]+$/u, '') || 'artwork'

        return {
            file: new File([pngBlob], `${stem}.depth.png`, { type: 'image/png' }),
            width: outW,
            height: outH,
        }
    } finally {
        inputTensor?.dispose()
        if (outputs) for (const tensor of Object.values(outputs)) tensor.dispose()
        bitmap.close()
    }
}
