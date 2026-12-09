import type { RequestEvent } from 'nuxt/server'

export function isAdminUser(user: { role?: unknown } | null | undefined) {
    return user?.role === 'admin'
}

export async function getAppSession(
    event: RequestEvent,
    options?: { disableCookieCache?: boolean },
) {
    const { headers, response } = await useAuth(event.req).api.getSession({
        headers: event.req.headers,
        returnHeaders: true,
        query: options?.disableCookieCache ? { disableCookieCache: true } : undefined,
    })
    for (const cookie of headers.getSetCookie()) event.res.headers.append('Set-Cookie', cookie)
    return response
}

export async function requireAdminSession(event: RequestEvent) {
    const session = await getAppSession(event, { disableCookieCache: true })
    if (!session?.user) throw createError({ status: 401, statusText: 'Sign in required' })

    if (!isAdminUser(session.user))
        throw createError({ status: 403, statusText: 'Administrator role required' })

    return session
}
