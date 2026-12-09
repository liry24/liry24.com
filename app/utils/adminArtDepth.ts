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

const SESSION_IDLE_MS = 60_000

interface CachedSession {
    promise: Promise<InferenceSession>
    activeRuns: number
    idleTimer?: ReturnType<typeof setTimeout>
}

let ortPromise: Promise<OrtWasmModule> | undefined
const sessionCache = new Map<string, CachedSession>()

async function loadOrtWasm(): Promise<OrtWasmModule> {
    if (!ortPromise) {
        const pending = import('onnxruntime-web/wasm').then((ort) => {
            // Cross-origin isolation is not enabled on this site, so stay single-threaded without a proxy worker.
            ort.env.wasm.numThreads = 1
            ort.env.wasm.proxy = false
            return ort
        })
        ortPromise = pending
        pending.catch(() => {
            if (ortPromise === pending) ortPromise = undefined
        })
    }
    return await ortPromise
}

function scheduleSessionRelease(key: string, entry: CachedSession) {
    if (entry.idleTimer) clearTimeout(entry.idleTimer)
    entry.idleTimer = setTimeout(() => {
        if (entry.activeRuns > 0 || sessionCache.get(key) !== entry) return
        sessionCache.delete(key)
        void entry.promise.then(
            (session) => session.release(),
            () => undefined,
        )
    }, SESSION_IDLE_MS)
}

async function acquireDepthSession(model: DepthModelSpec): Promise<{
    session: InferenceSession
    release: () => void
}> {
    const key = String(model.url)
    let entry = sessionCache.get(key)
    if (!entry) {
        const promise = (async () => {
            const [ort, response] = await Promise.all([loadOrtWasm(), fetch(key)])
            if (!response.ok)
                throw new Error(`Could not load depth model (HTTP ${response.status}).`)

            const modelBytes = new Uint8Array(await response.arrayBuffer())
            return await ort.InferenceSession.create(modelBytes, {
                executionProviders: ['wasm'],
                logSeverityLevel: 3,
            })
        })()
        entry = { promise, activeRuns: 0 }
        sessionCache.set(key, entry)
        const current = entry
        promise.catch(() => {
            if (sessionCache.get(key) === current) sessionCache.delete(key)
        })
    }
    if (entry.idleTimer) {
        clearTimeout(entry.idleTimer)
        entry.idleTimer = undefined
    }
    entry.activeRuns += 1
    let released = false
    const release = () => {
        if (released) return
        released = true
        entry.activeRuns = Math.max(0, entry.activeRuns - 1)
        if (entry.activeRuns === 0 && sessionCache.get(key) === entry)
            scheduleSessionRelease(key, entry)
    }
    try {
        const session = await entry.promise
        return { session, release }
    } catch (error) {
        release()
        throw error
    }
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
    let releaseSession: (() => void) | undefined

    try {
        const [width, height] = inferenceSize(
            model,
            bitmap.width,
            bitmap.height,
            options?.resolution ?? 518,
        )
        const rgba = drawResizedRgba(bitmap, width, height)
        const nchw = rgbaToNchw(rgba, width, height, model.normalization)
        const acquired = await acquireDepthSession(model)
        releaseSession = acquired.release

        inputTensor = new ort.Tensor('float32', nchw, [1, 3, height, width])
        outputs = await acquired.session.run({ [model.inputName]: inputTensor })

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
        releaseSession?.()
        bitmap.close()
    }
}
