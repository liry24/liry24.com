import { expect, test } from 'vitest'
import { z } from 'zod'

import { builtWorker } from '../helpers/builtWorker'
import { oidcProvider } from '../helpers/oidc'

const sessionPayloadSchema = z
    .object({
        user: z.object({
            id: z.string(),
            role: z.string(),
            email: z.string(),
        }),
    })
    .nullable()

test.runIf(process.env.LIRY24_TEST_BUILT_WORKER === 'true')(
    'Pocket ID enforces single-owner access and rejects legacy methods and invalid identities',
    async () => {
        const provider = await oidcProvider()
        const app = await builtWorker({
            secrets: {
                POCKET_ID_TEST_ISSUER: provider.issuer,
                POCKET_ID_ADMIN_EMAIL: 'owner@example.invalid',
                POCKET_ID_ADMIN_SUB: '',
            },
        })
        // Miniflare keeps a `cf-connecting-ip` that the test sends, so it stands in for the
        // address that Cloudflare reports. The forwarding headers are client-controlled values
        // that auth must ignore.
        const hostAddress = '203.0.113.10'
        const spoofedAddress = '198.51.100.10'
        const hostHeaders = (address: string) => ({
            'cf-connecting-ip': address,
            'x-forwarded-for': spoofedAddress,
            'x-real-ip': spoofedAddress,
            'x-vitehub-client-address': spoofedAddress,
        })
        async function rateLimitKeys() {
            const { results } = await app.env.DB.prepare('SELECT key FROM rate_limit').all<{
                key: string
            }>()
            return results.map((row) => row.key)
        }
        try {
            async function signIn(address = hostAddress) {
                const cookies = new Map<string, string>()
                function remember(response: { headers: { getSetCookie(): Array<string> } }) {
                    for (const value of response.headers.getSetCookie()) {
                        const pair = value.split(';')[0]
                        if (!pair) continue

                        const sep = pair.indexOf('=')
                        if (sep > 0) cookies.set(pair.slice(0, sep), pair)
                    }
                }

                const start = await app.server.fetch('/admin/works?view=list', {
                    headers: hostHeaders(address),
                    redirect: 'manual',
                })
                expect(start.status, await start.clone().text()).toBe(302)
                expect(start.headers.get('cache-control')).toContain('no-store')
                remember(start)
                const authorization = new URL(start.headers.get('location') ?? '/', app.url)
                expect(authorization.origin).toBe(provider.issuer)
                expect(authorization.searchParams.get('code_challenge_method')).toBe('S256')

                const login = await fetch(authorization, { redirect: 'manual' })
                expect(login.status).toBe(302)
                const location = login.headers.get('location')
                if (!location) throw new Error('Missing OIDC redirect location')

                const callback = new URL(location)
                expect(callback.pathname).toBe('/api/auth/callback/pocket-id')
                const result = await app.server.fetch(callback.pathname + callback.search, {
                    headers: { ...hostHeaders(address), cookie: [...cookies.values()].join('; ') },
                    redirect: 'manual',
                })
                remember(result)
                const cookie = [...cookies.values()].join('; ')
                const sessionResponse = await app.server.fetch('/api/auth/get-session', {
                    headers: { ...hostHeaders(address), cookie },
                })
                const session = sessionPayloadSchema.parse(await sessionResponse.json())
                return { result, cookie, session }
            }

            provider.identity({
                sub: 'other-sub',
                email: 'stranger@example.invalid',
                email_verified: true,
                name: 'Stranger',
            })
            const denied = await signIn()
            expect(denied.session).toBeNull()
            const failure = new URL(denied.result.headers.get('location') ?? '/', app.url)
            expect(failure.pathname).toBe('/admin/works')
            expect(failure.searchParams.get('pocket-id-error')).toBe('1')
            const errorPage = await app.server.fetch(failure.pathname + failure.search, {
                redirect: 'manual',
                headers: { accept: 'text/html' },
            })
            expect(errorPage.status).toBe(403)
            const retry = await app.server.fetch('/admin/works?view=list', {
                headers: hostHeaders(hostAddress),
                redirect: 'manual',
            })
            expect(new URL(retry.headers.get('location') ?? '/', app.url).origin).toBe(
                provider.issuer,
            )

            provider.identity({
                sub: 'owner-sub',
                email: 'owner@example.invalid',
                email_verified: true,
                name: 'Owner',
            })
            const ownerAddress = '203.0.113.20'
            const ownerSignIn = await signIn(ownerAddress)
            const ownerDiagnostics = [
                `callbackStatus=${ownerSignIn.result.status}`,
                `callbackLocation=${ownerSignIn.result.headers.get('location') ?? 'none'}`,
                ...app.server
                    .getLogs()
                    .filter((entry) => entry.level === 'error')
                    .map((entry) => entry.message),
            ].join(' | ')
            expect(ownerSignIn.session?.user.role, ownerDiagnostics).toBe('admin')
            const callback = new URL(ownerSignIn.result.headers.get('location') ?? '/', app.url)
            expect(callback.pathname + callback.search).toBe('/admin/works?view=list')
            const ownerId = ownerSignIn.session?.user.id
            if (!ownerId) throw new Error('Missing owner id')

            // The admin sign-in start and the session read count against the host-reported
            // address, and the session that the OIDC callback creates records that address.
            expect(await rateLimitKeys()).toEqual(
                expect.arrayContaining([
                    `${ownerAddress}|route:/sign-in/social`,
                    `${ownerAddress}|route:/get-session`,
                ]),
            )
            const ownerSessions = await app.env.DB.prepare(
                'SELECT ip_address FROM session WHERE user_id = ?',
            )
                .bind(ownerId)
                .all<{ ip_address: string | null }>()
            expect(ownerSessions.results).toEqual([{ ip_address: ownerAddress }])

            expect((await signIn()).session?.user.id).toBe(ownerId)

            expect(
                (
                    await app.server.fetch('/api/admin/content/posts', {
                        headers: { cookie: ownerSignIn.cookie },
                    })
                ).status,
            ).toBe(200)

            provider.identity({
                sub: 'different-sub',
                email: 'owner@example.invalid',
                email_verified: true,
                name: 'Spoofed email user',
            })
            expect((await signIn()).session).toBeNull()

            provider.identity({
                sub: 'owner-sub',
                email: 'owner@example.invalid',
                email_verified: true,
                name: 'Owner',
            })
            await app.env.DB.prepare('UPDATE user SET banned = 1 WHERE id = ?').bind(ownerId).run()
            expect((await signIn()).session).toBeNull()
            await app.env.DB.prepare('UPDATE user SET banned = 0 WHERE id = ?').bind(ownerId).run()

            for (const invalid of ['nonce', 'issuer', 'audience', 'signature'] as const) {
                provider.invalid(invalid)
                expect((await signIn()).session, invalid).toBeNull()
            }
            provider.invalid(undefined)

            const oldCookie = ownerSignIn.cookie.replaceAll('liry24-pocket.', 'better-auth.')
            expect(
                await (
                    await app.server.fetch('/api/auth/get-session', {
                        headers: { cookie: oldCookie },
                    })
                ).json(),
            ).toBeNull()

            for (const path of [
                '/sign-in/local-admin',
                '/passkey/generate-authenticate-options',
                '/sign-in/username',
                '/link-social',
                '/unlink-account',
            ]) {
                const response = await app.server.fetch(`/api/auth${path}`, {
                    method: 'POST',
                    headers: { origin: app.url.origin, 'content-type': 'application/json' },
                    body: '{}',
                })
                expect(response.status).toBe(404)
            }
            // The sign-ins above used up the social sign-in budget of `hostAddress`; a separate
            // host address keeps these 404 checks apart from a 429.
            for (const name of ['github', 'vercel']) {
                const response = await app.server.fetch('/api/auth/sign-in/social', {
                    method: 'POST',
                    headers: {
                        ...hostHeaders('203.0.113.30'),
                        origin: app.url.origin,
                        'content-type': 'application/json',
                    },
                    body: JSON.stringify({ provider: name }),
                })
                expect(response.status).toBe(404)
            }
            expect(
                (await rateLimitKeys()).filter(
                    (key) =>
                        key.startsWith(`${spoofedAddress}|`) || key.startsWith('no-trusted-ip|'),
                ),
            ).toEqual([])
            expect(
                (
                    await app.server.fetch(
                        '/api/auth/callback/pocket-id?code=forged&state=forged',
                        { redirect: 'manual' },
                    )
                ).status,
            ).toBe(302)
            const signOut = await app.server.fetch('/api/auth/sign-out', {
                method: 'POST',
                headers: { origin: app.url.origin, cookie: ownerSignIn.cookie },
            })
            expect(signOut.status).toBe(200)
            const revoked = await app.server.fetch(
                '/api/auth/get-session?disableCookieCache=true',
                {
                    headers: { cookie: ownerSignIn.cookie },
                },
            )
            expect(await revoked.json()).toBeNull()
        } finally {
            await app.close()
            await provider.close()
        }
    },
    120_000,
)
