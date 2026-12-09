import { isWorkspaceConflict } from 'vite-hub/workspace'
import type { z } from 'zod'

interface ReadValidatedJsonBodyOptions {
    requireJsonContentType?: boolean
    invalidStatusText?: string
    useIssueMessage?: boolean
}

export async function readValidatedJsonBody<TSchema extends z.ZodType>(
    event: Parameters<typeof readBody>[0],
    schema: TSchema,
    options: ReadValidatedJsonBodyOptions = {},
): Promise<z.infer<TSchema>> {
    if (
        options.requireJsonContentType &&
        !event.req.headers.get('content-type')?.startsWith('application/json')
    )
        throw createError({ status: 415, statusText: 'JSON required' })

    let rawBody: unknown
    try {
        rawBody = await readBody(event)
    } catch (error) {
        if (isHttpErrorLike(error)) throw error

        throw createError({
            status: 400,
            statusText: options.invalidStatusText ?? 'Invalid JSON request body.',
            cause: error,
        })
    }

    const parsed = schema.safeParse(rawBody)
    if (!parsed.success) {
        const issueMessage = parsed.error.issues[0]?.message
        const fallback = options.invalidStatusText ?? 'Invalid request payload.'
        throw createError({
            status: 400,
            statusText: options.useIssueMessage ? (issueMessage ?? fallback) : fallback,
            message: issueMessage ?? fallback,
        })
    }
    return parsed.data
}

function isHttpErrorLike(error: unknown): boolean {
    if (!error || typeof error !== 'object') return false
    return (
        ('status' in error && typeof error.status === 'number') ||
        ('statusCode' in error && typeof error.statusCode === 'number')
    )
}

export function rethrowContentError(
    error: unknown,
    fallbackMessage = 'Content action failed.',
): never {
    if (isHttpErrorLike(error)) throw error

    const code =
        error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
            ? error.code
            : ''
    const message =
        error &&
        typeof error === 'object' &&
        'message' in error &&
        typeof error.message === 'string' &&
        error.message
            ? error.message
            : fallbackMessage

    if (
        code === 'WORKSPACE_CONFLICT' ||
        code === 'CONTENT_LEASE_HELD' ||
        isWorkspaceConflict(error)
    )
        throw createError({ status: 409, statusText: message, message, cause: error })

    if (code === 'CONTENT_NOT_FOUND')
        throw createError({ status: 404, statusText: message, message, cause: error })

    if (code === 'CONTENT_INVALID' || code === 'CONTENT_R0011')
        throw createError({ status: 400, statusText: message, message, cause: error })

    throw createError({ status: 500, statusText: message, message, cause: error })
}
