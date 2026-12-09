import { createGoogleGenerativeAI } from '@ai-sdk/google'
import type { GoogleGenerativeAIProviderSettings } from '@ai-sdk/google'
import type { LanguageModel } from 'ai'
import { log } from 'evlog'
import { defineAgent } from 'vite-hub/agent'
import { budget, content } from 'vite-hub/agent/capabilities'
import { authenticated } from 'vite-hub/auth/agent'
import { webChat } from 'vite-hub/channels/adapters'

import { editorialContext } from '../capabilities/editorialContext.js'
import { iconify } from '../capabilities/iconify.js'

const maxDiagnosticReadBytes = 4096
const maxDiagnosticChars = 1024
const maxChatBodyBytes = 6 * 1024 * 1024

async function createOfflineMockModel(): Promise<LanguageModel> {
    const { convertArrayToReadableStream, MockLanguageModelV4 } = await import('ai/test')
    const replyText =
        'Content assistant ready (offline test mode). Draft edits with content tools first and confirm before publishing or scheduling.'

    const finishReason = { unified: 'stop' as const, raw: 'stop' }
    const usage = {
        inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
        outputTokens: { total: 12, text: 12, reasoning: 0 },
    }

    return new MockLanguageModelV4({
        provider: 'google.generative-ai',
        modelId: editorialModelId,
        doGenerate: {
            content: [{ type: 'text' as const, text: replyText }],
            finishReason,
            usage,
            warnings: [],
        },
        doStream: async () => ({
            stream: convertArrayToReadableStream([
                { type: 'stream-start' as const, warnings: [] },
                { type: 'text-start' as const, id: 'text-0' },
                { type: 'text-delta' as const, id: 'text-0', delta: replyText },
                { type: 'text-end' as const, id: 'text-0' },
                { type: 'finish' as const, finishReason, usage },
            ]),
        }),
    })
}

async function readBoundedText(response: Response, maxBytes: number): Promise<string> {
    const reader = response.body?.getReader()
    if (!reader) return ''

    const decoder = new TextDecoder()
    let received = 0
    let text = ''
    try {
        while (received < maxBytes) {
            const chunk = await reader.read()
            if (chunk.done) break
            const value: unknown = chunk.value
            if (!ArrayBuffer.isView(value)) continue
            const remaining = maxBytes - received
            const slice = new Uint8Array(
                value.buffer,
                value.byteOffset,
                Math.min(value.byteLength, remaining),
            )
            text += decoder.decode(slice, { stream: true })
            received += slice.byteLength
        }
        text += decoder.decode()
    } finally {
        await reader.cancel().catch(() => {})
    }
    return text
}

function createGoogleDiagnosticFetch(
    apiKey: string,
): NonNullable<GoogleGenerativeAIProviderSettings['fetch']> {
    return async (input, init) => {
        try {
            const response = await globalThis.fetch(input, init)
            if (!response.ok) {
                const detail = await readBoundedText(response.clone(), maxDiagnosticReadBytes)
                    .then((body) =>
                        body.replaceAll(apiKey, '[redacted]').slice(0, maxDiagnosticChars),
                    )
                    .catch(() => '')
                log.error({
                    event: 'assistant.google.http_error',
                    status: response.status,
                    statusText: response.statusText,
                    detail,
                })
            }
            return response
        } catch (error) {
            log.error({
                event: 'assistant.google.fetch_failed',
                name: error instanceof Error ? error.name : 'UnknownError',
                message: (error instanceof Error ? error.message : String(error)).replaceAll(
                    apiKey,
                    '[redacted]',
                ),
            })
            throw error
        }
    }
}

async function resolveAdminSession(request: Request) {
    const session = await useAuth(request).api.getSession({
        headers: request.headers,
        query: { disableCookieCache: true },
    })
    if (!session?.user) return null

    if (!isAdminUser(session.user)) {
        throw Object.assign(new Error('Administrator role required.'), {
            status: 403,
            statusCode: 403,
        })
    }
    return session
}

export default defineAgent({
    name: 'assistant',
    description: 'Single-owner editorial assistant for liry24.com collections and posts.',
    invoker: authenticated({
        required: true,
        message: 'Sign in as the site owner to use the editorial assistant.',
        source: async ({ request }) => (request ? resolveAdminSession(request) : null),
    }),
    capabilities: [
        content(),
        iconify,
        editorialContext,
        budget({ tokens: { total: 100_000, output: 16_384 }, mode: 'enforce', pricing: false }),
    ],
    channels: {
        web: webChat({
            route: {
                maxBodyBytes: maxChatBodyBytes,
                admission: {
                    authenticate: async ({ request }) =>
                        (await resolveAdminSession(request)) ?? false,
                },
            },
        }),
    },
    driver: {
        instructions: [
            'You are the editorial assistant for liry24.com (Japanese and English supported).',
            'You can inspect, draft, update, publish, and schedule documents across the site collections:',
            'posts, works, arts, careers, skills, gameStats, and socials.',
            'Use searchIcons with a short English keyword or brand name to verify Iconify IDs before suggesting or setting an icon for a work, skill, or social link. Reuse IDs already verified in this conversation.',
            'Use listSavedGames, searchIgdbGames, and listUploadedMedia to inspect saved games, IGDB titles, and uploaded media before drafting or updating posts and portfolio entries.',
            'Always save changes as drafts first, verify fields match collection schemas, and ask for explicit confirmation before publishing or scheduling.',
        ].join('\n'),
        execution: {
            stepLimit: 12,
            callSettings: {
                maxRetries: 1,
                providerOptions: {
                    google: {
                        thinkingConfig: {
                            thinkingLevel: 'low',
                        },
                    },
                },
            },
        },
        model: async (): Promise<LanguageModel> => {
            if (isSyntheticRuntime()) return await createOfflineMockModel()

            const apiKey = readEditorialApiKey()
            if (!apiKey) {
                if (import.meta.dev) return await createOfflineMockModel()

                throw createError({
                    status: 503,
                    statusText: 'Editorial assistant is not configured.',
                })
            }

            const google = createGoogleGenerativeAI({
                apiKey,
                fetch: createGoogleDiagnosticFetch(apiKey),
            })
            return google(editorialModelId)
        },
    },
})
