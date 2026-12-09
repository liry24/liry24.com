const iconIdPattern = /^[a-z0-9-]+:[a-z0-9-]+$/u
const iconifyTimeoutMs = 8000

export async function searchIconify(
    query: string,
    signal: AbortSignal,
    prefix?: string,
    limit = 32,
): Promise<Array<string>> {
    const trimmed = query.trim()
    if (!trimmed) return []

    const url = new URL('https://api.iconify.design/search')
    url.search = new URLSearchParams({ query: trimmed, limit: String(limit) }).toString()
    if (prefix) url.searchParams.set('prefix', prefix)

    const timeoutSignal =
        typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(iconifyTimeoutMs) : null
    const requestSignal =
        timeoutSignal && typeof AbortSignal.any === 'function'
            ? AbortSignal.any([signal, timeoutSignal])
            : signal

    const response = await fetch(url, { signal: requestSignal, credentials: 'omit' })
    if (!response.ok) throw new Error('Iconify search failed.')
    const data: unknown = await response.json()
    if (!data || typeof data !== 'object' || !('icons' in data) || !Array.isArray(data.icons))
        throw new Error('Invalid Iconify search response.')

    return data.icons.filter((id): id is string => typeof id === 'string' && iconIdPattern.test(id))
}
