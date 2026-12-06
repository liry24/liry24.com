export function adminErrorMessage(cause: unknown, fallback: string) {
    if (cause && typeof cause === 'object' && 'data' in cause) {
        const data = cause.data
        if (
            data &&
            typeof data === 'object' &&
            'message' in data &&
            typeof data.message === 'string'
        )
            return data.message
    }
    return cause instanceof Error ? cause.message : fallback
}

/** The HTTP status of a failed `$fetch`, or `undefined` when no answer arrived. */
export function adminErrorStatus(cause: unknown) {
    const status =
        cause && typeof cause === 'object' && 'status' in cause ? cause.status : undefined
    return typeof status === 'number' ? status : undefined
}
