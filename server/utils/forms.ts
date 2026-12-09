const documentIdPattern = /^[a-zA-Z0-9_-]{1,120}$/

export function authorizeAdminForm({ user }: { user?: { role?: unknown } | null }): boolean {
    return isAdminUser(user)
}

export const adminFormOptions = {
    authorize: authorizeAdminForm,
    honeypot: false,
    rateLimit: false,
    maxBytes: 262_144,
} as const

export function adminFormSubmit<TSubmission>(
    handler: (submission: TSubmission) => Promise<Response>,
) {
    return async (submission: TSubmission): Promise<Response> => {
        try {
            return await handler(submission)
        } catch (error) {
            return handleFormDomainError(error)
        }
    }
}

export function validateDocumentId(raw: string): string {
    const trimmed = raw.trim()
    if (!documentIdPattern.test(trimmed)) {
        throw createError({
            status: 400,
            statusText: 'Invalid document ID',
            message: 'Document ID may only contain letters, numbers, underscores, and hyphens.',
        })
    }
    return trimmed
}

export function buildDocumentId(source: string): string {
    const sanitized = source
        .trim()
        .toLowerCase()
        .replaceAll(/[^a-z0-9_-]+/gu, '-')
        .replaceAll(/^-+|-+$/gu, '')
        .slice(0, 100)

    return sanitized || crypto.randomUUID()
}

function extractErrorStatus(error: unknown): number {
    if (error && typeof error === 'object') {
        if (
            'code' in error &&
            (error.code === 'WORKSPACE_CONFLICT' || error.code === 'CONTENT_LEASE_HELD')
        )
            return 409

        if ('status' in error && typeof error.status === 'number') return error.status

        if ('statusCode' in error && typeof error.statusCode === 'number') return error.statusCode
    }
    return 500
}

function extractErrorMessage(error: unknown): string {
    if (error && typeof error === 'object') {
        if ('data' in error && error.data && typeof error.data === 'object') {
            if ('message' in error.data && typeof error.data.message === 'string')
                return error.data.message
        }
        if ('statusText' in error && typeof error.statusText === 'string' && error.statusText)
            return error.statusText

        if ('message' in error && typeof error.message === 'string' && error.message)
            return error.message
    }
    return 'Could not save content.'
}

export function handleFormDomainError(error: unknown): Response {
    const status = extractErrorStatus(error)
    const message = extractErrorMessage(error)
    if (status >= 400 && status < 500) {
        return Response.json(
            {
                message,
                issues: [{ message, path: [] }],
            },
            { status },
        )
    }
    return Response.json({ message }, { status: 500 })
}
