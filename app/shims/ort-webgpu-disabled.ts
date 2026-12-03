// Public pages only use precompiled depth maps (`src-depth`) or `disabled`.
// Aliasing `onnxruntime-web/webgpu` here prevents Vite from emitting the
// 27.4 MiB asyncify.wasm asset, which exceeds Cloudflare's 25 MiB static asset limit.
const disabledMessage = 'Client-side WebGPU depth inference is disabled; use precompiled src-depth.'

export const env = {
    webgpu: { adapter: undefined as unknown, device: undefined as unknown },
    wasm: { numThreads: 1, wasmPaths: undefined as string | undefined },
}

export const InferenceSession = {
    create(): Promise<never> {
        return Promise.reject(new Error(disabledMessage))
    },
}

export class Tensor {
    constructor() {
        throw new Error(disabledMessage)
    }
}
