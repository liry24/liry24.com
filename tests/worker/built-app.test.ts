import { readFile } from 'node:fs/promises'

import { parseJsonEventStream, uiMessageChunkSchema } from 'ai'
import type { JSONValue } from 'ai'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { z } from 'zod'

import { builtWorker } from '../helpers/builtWorker'
import { multipartRequest, seedGameCatalog } from '../helpers/workerSeed'

type Worker = Awaited<ReturnType<typeof builtWorker>>
type Session = Awaited<ReturnType<Worker['session']>>

const postId = 'built-worker-post'
const postPath = `/api/posts/${postId}`
const adminPostPath = `/api/admin/content/posts/${postId}`
const originalBody = 'Introduction :game[first-game]\n\n<!-- more -->\n\nOriginal article.'
const revisedBody = 'Introduction\n\nRevised article.'
const cardsSchema = z.object({ items: z.array(z.object({ id: z.string() })) })
const scheduleSchema = z.object({ id: z.string() })

describe.runIf(process.env.LIRY24_TEST_BUILT_WORKER === 'true')('built Worker', () => {
    let app: Worker
    let admin: Session

    beforeAll(async () => {
        app = await builtWorker()
        admin = await app.session('built-admin', 'admin', 'owner@example.invalid')
    }, 60_000)
    afterAll(async () => app?.close())

    const fetch = (path: string, init?: Parameters<Worker['server']['fetch']>[1]) =>
        app.server.fetch(path, init)
    const post = (path: string, data: JSONValue, session?: Session) =>
        fetch(path, {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                ...session,
                origin: app.url.origin,
            },
            body: JSON.stringify(data),
        })

    const savePostDraft = async (data: { title: string; slug?: string }, id?: string) => {
        const response = await post('/_vitehub/forms/post', { id, data, body: 'Intro.' }, admin)
        expect(response.status, await response.clone().text()).toBe(201)
        return z
            .object({ id: z.string(), slug: z.string(), digest: z.string() })
            .parse(await response.json())
    }
    const publishPostDraft = async ({ id, digest }: { id: string; digest: string }) => {
        const response = await post(
            '/api/admin/content/publish',
            { action: 'publish', collection: 'posts', id, digest },
            admin,
        )
        expect(response.status, await response.clone().text()).toBe(200)
    }

    test(
        'admin APIs reject anonymous and non-admin callers before processing requests',
        { timeout: 15_000 },
        async () => {
            const viewer = await app.session('built-viewer', 'user')
            for (const [session, status] of [
                [undefined, 401],
                [viewer, 403],
            ] as const) {
                expect((await fetch('/api/admin/content/posts', { headers: session })).status).toBe(
                    status,
                )
                expect((await fetch('/api/admin/posts/tags', { headers: session })).status).toBe(
                    status,
                )
                for (const path of [
                    '/_vitehub/forms/post',
                    '/api/admin/content/publish',
                    '/api/admin/media',
                    '/api/admin/posts/preview',
                    '/_vitehub/agents/assistant/chat',
                ])
                    expect((await post(path, {}, session)).status, path).toBe(status)
            }
        },
    )

    test.each([
        ['arts', /^sample-[0-9a-f-]{36}\.png$/u],
        ['art-depths', /^art-depths\/sample-[0-9a-f-]{36}\.png$/u],
        ['posts', /^posts\/[0-9a-f-]{36}-sample\.png$/u],
    ])(
        'uploads to %s are stored under the expected key and served publicly',
        async (folder, key) => {
            const bytes = new Uint8Array(await readFile('tests/fixtures/accessibility-artwork.png'))
            const form = new FormData()
            form.append('file', new File([bytes], 'sample.png', { type: 'image/png' }))
            form.append('folder', folder)
            const upload = await fetch('/api/admin/media', {
                method: 'POST',
                ...(await multipartRequest(form, admin)),
            })
            expect(upload.status, await upload.clone().text()).toBe(200)
            const { pathname } = z.object({ pathname: z.string() }).parse(await upload.json())
            expect(pathname).toMatch(key)
            const download = await fetch(
                `/media/${pathname.split('/').map(encodeURIComponent).join('/')}`,
            )
            expect(download.status).toBe(200)
            expect(new Uint8Array(await download.arrayBuffer())).toEqual(bytes)
        },
    )

    test('art-depths upload rejects non-PNG files', async () => {
        const bytes = new Uint8Array(await readFile('tests/fixtures/accessibility-artwork.png'))
        const form = new FormData()
        form.append('file', new File([bytes], 'sample.jpg', { type: 'image/jpeg' }))
        form.append('folder', 'art-depths')
        const upload = await fetch('/api/admin/media', {
            method: 'POST',
            ...(await multipartRequest(form, admin)),
        })
        expect(upload.status).toBe(400)
    })

    test('GET /api/portfolio/home aggregates published portfolio data with depth maps and ETag 304', async () => {
        const artSlug = 'built-home-depth-art'
        const saveArt = await post(
            '/_vitehub/forms/art',
            {
                data: {
                    title: 'Built Home Depth Art',
                    slug: artSlug,
                    images: [
                        {
                            pathname: 'built-home-art.png',
                            contentType: 'image/png',
                            depth: {
                                pathname: 'art-depths/built-home-art-depth.png',
                                contentType: 'image/png',
                            },
                        },
                    ],
                },
            },
            admin,
        )
        expect(saveArt.status, await saveArt.clone().text()).toBe(201)
        const publishArt = await post(
            '/api/admin/content/publish',
            { action: 'publish', collection: 'arts', id: artSlug },
            admin,
        )
        expect(publishArt.status, await publishArt.clone().text()).toBe(200)

        const homeRes = await fetch('/api/portfolio/home')
        expect(homeRes.status).toBe(200)
        const etag = homeRes.headers.get('etag')
        expect(etag).toBeTruthy()
        const payload = z
            .object({
                arts: z.array(
                    z.object({
                        id: z.string(),
                        data: z.object({
                            slug: z.string(),
                            images: z.array(
                                z.object({
                                    pathname: z.string(),
                                    depth: z.object({ pathname: z.string() }).optional(),
                                }),
                            ),
                        }),
                    }),
                ),
                socials: z.array(z.unknown()),
                careers: z.array(z.unknown()),
                skills: z.array(z.unknown()),
                gameStats: z.object({ items: z.array(z.unknown()), games: z.array(z.unknown()) }),
                posts: z.object({ items: z.array(z.unknown()), total: z.number() }),
            })
            .parse(await homeRes.json())
        const art = payload.arts.find((entry) => entry.data.slug === artSlug)
        expect(art?.data.images[0]?.depth?.pathname).toBe('art-depths/built-home-art-depth.png')

        const notModified = await fetch('/api/portfolio/home', {
            headers: { 'if-none-match': etag! },
        })
        expect(notModified.status).toBe(304)
    })

    test('publish and schedule keep drafts separate from the public article', async () => {
        await seedGameCatalog(app.env.DB, 'igdb-100', {
            igdbId: 100,
            slug: 'first-game',
            name: 'First Game',
            order: 0,
            metrics: [],
        })
        const save = (body: string) =>
            post(
                '/_vitehub/forms/post',
                {
                    id: postId,
                    data: { title: 'Article about :game[first-game]', slug: postId },
                    body,
                },
                admin,
            )
        const publish = (action: 'publish' | 'schedule', at?: string) =>
            post(
                '/api/admin/content/publish',
                { action, collection: 'posts', id: postId, at },
                admin,
            )
        const publicCardIds = async (path: string) => {
            const response = await fetch(path)
            expect(response.status).toBe(200)
            return cardsSchema.parse(await response.json()).items.map(({ id }) => id)
        }
        const readDraft = async () => {
            const response = await fetch(adminPostPath, { headers: admin })
            expect(response.status).toBe(200)
            expect(response.headers.get('cache-control')).toBe('private, no-store')
            return z
                .object({ body: z.string(), schedules: z.array(scheduleSchema) })
                .parse(await response.json())
        }
        const readPublished = async () => {
            const response = await fetch(postPath)
            expect(response.status).toBe(200)
            return await response.json()
        }

        expect((await save(originalBody)).status).toBe(201)
        expect((await readDraft()).body).toBe(originalBody)
        expect((await fetch(postPath)).status).toBe(404)
        expect(await publicCardIds('/api/posts/cards')).not.toContain(postId)

        expect((await publish('publish')).status).toBe(200)
        expect(await publicCardIds('/api/posts/cards?game=first-game')).toContain(postId)
        const published = await readPublished()
        expect(published).toMatchObject({
            id: postId,
            data: { plainTitle: 'Article about First Game', gameMentions: ['igdb-100'] },
            body: originalBody,
        })

        expect((await save(revisedBody)).status).toBe(201)
        const scheduleResponse = await publish(
            'schedule',
            new Date(Date.now() + 86_400_000).toISOString(),
        )
        expect(scheduleResponse.status, await scheduleResponse.clone().text()).toBe(200)
        const { schedule } = z
            .object({ schedule: scheduleSchema })
            .parse(await scheduleResponse.json())
        expect(await readDraft()).toMatchObject({ body: revisedBody, schedules: [schedule] })
        expect(await readPublished()).toEqual(published)

        const unschedule = await post(
            '/api/admin/content/publish',
            {
                action: 'unschedule',
                scheduleId: schedule.id,
            },
            admin,
        )
        expect(unschedule.status).toBe(200)
        expect((await readDraft()).schedules).toEqual([])
        expect(
            (await fetch(`${adminPostPath}?publish=true`, { method: 'DELETE', headers: admin }))
                .status,
        ).toBe(200)
        expect((await fetch(postPath)).status).toBe(404)
    }, 60_000)

    test('an admin can receive a complete assistant chat stream', async () => {
        const response = await post(
            '/_vitehub/agents/assistant/chat',
            {
                id: 'test-assistant-chat',
                messages: [{ id: 'msg-1', role: 'user', parts: [{ type: 'text', text: 'Hello' }] }],
                trigger: 'submit-message',
            },
            admin,
        )
        expect(response.status).toBe(200)
        if (!response.body) throw new Error('Assistant response did not contain a stream')

        let reply = ''
        let finished = false
        const stream = parseJsonEventStream({ stream: response.body, schema: uiMessageChunkSchema })
        for await (const event of stream) {
            if (!event.success) throw event.error

            const chunk = event.value
            if (chunk.type === 'error') throw new Error(chunk.errorText)

            if (chunk.type === 'text-delta') reply += chunk.delta
            if (chunk.type === 'finish') finished = true
        }
        expect(reply.trim()).toBeTruthy()
        expect(finished).toBe(true)
    })

    test('undated posts use the publication timestamp and suggestions rank published tags', async () => {
        const save = async (title: string, tags: Array<string>, authoredAt?: string) => {
            const response = await post(
                '/_vitehub/forms/post',
                { data: { title, tags, authoredAt }, body: 'A test post.' },
                admin,
            )
            expect(response.status, await response.clone().text()).toBe(201)
            return z
                .object({ id: z.string(), slug: z.string(), digest: z.string() })
                .parse(await response.json())
        }
        const publish = (saved: { id: string; digest: string }) =>
            post(
                '/api/admin/content/publish',
                { action: 'publish', collection: 'posts', ...saved },
                admin,
            )

        const undated = await save('First release', ['writing', 'release', 'writing'])
        expect(undated.slug).toBe('first-release')
        const since = Date.now()
        const publication = await publish(undated)
        expect(publication.status, await publication.clone().text()).toBe(200)
        const receipt = z
            .object({
                result: z.object({ revision: z.object({ createdAt: z.iso.datetime() }) }),
            })
            .parse(await publication.json())
        const date = receipt.result.revision.createdAt
        expect(Date.parse(date)).toBeGreaterThanOrEqual(since)
        const detail = await fetch('/api/posts/first-release')
        expect(await detail.json()).toMatchObject({
            publishedAt: date,
            description: 'A test post.',
        })

        const authoredAt = '2020-01-01T00:00:00.000Z'
        const backdated = await save('Earlier writing', ['writing', 'notes'], authoredAt)
        expect((await publish(backdated)).status).toBe(200)
        await save('Unpublished notes', ['draft-only'])

        const cards = await fetch('/api/posts/cards')
        expect(await cards.json()).toMatchObject({
            items: [
                { id: undated.id, date },
                { id: backdated.id, date: authoredAt },
            ],
        })
        const tags = await fetch('/api/admin/posts/tags', { headers: admin })
        expect(await tags.json()).toEqual({ tags: ['writing', 'notes', 'release'] })
    })

    test.each([
        ['skill', 'skills', 'name', { name: 'Blender', icon: 'lucide:code' }],
        ['career', 'careers', 'company', { company: 'Studio', period: '2025', position: 'Artist' }],
    ] as const)(
        'uses stable internal IDs for %s entries without slugs',
        async (form, collection, label, data) => {
            const save = (input: JSONValue) => post(`/_vitehub/forms/${form}`, input, admin)
            const create = async () => {
                const response = await save({ data })
                expect(response.status, await response.clone().text()).toBe(201)
                return z.object({ id: z.uuid() }).parse(await response.json()).id
            }
            const id = await create()
            expect(await create()).not.toBe(id)
            expect(
                (await save({ id, data: { ...data, [label]: 'Edited', slug: 'old' } })).status,
            ).toBe(201)
            const updated = await fetch(`/api/admin/content/${collection}/${id}`, {
                headers: admin,
            })
            const entry = z
                .object({ id: z.string(), data: z.record(z.string(), z.unknown()) })
                .parse(await updated.json())
            expect(entry).toMatchObject({ id, data: { [label]: 'Edited', order: 0 } })
            expect(entry.data).not.toHaveProperty('slug')
        },
    )

    test('keeps a post slug after publication until the slug is edited manually', async () => {
        const first = await savePostDraft({ title: 'Keep this slug' })
        expect(first.slug).toBe('keep-this-slug')
        await publishPostDraft(first)

        const edited = await savePostDraft({ title: 'Edited title' }, first.id)
        expect(edited.slug).toBe(first.slug)
        await publishPostDraft(edited)
        expect(await (await fetch(`/api/posts/${first.slug}`)).json()).toMatchObject({
            data: { title: 'Edited title', slug: first.slug },
        })

        await publishPostDraft(
            await savePostDraft({ title: 'Edited title', slug: 'my_custom_slug' }, first.id),
        )
        expect(await (await fetch('/api/posts/my_custom_slug')).json()).toMatchObject({
            id: first.id,
            data: { slug: 'my_custom_slug' },
        })
        expect((await savePostDraft({ title: 'Keep this slug' })).slug).toBe('keep-this-slug-2')
    })

    test('serves parsed documents, preserves ETag/Cache-Control on 304, and invalidates on publish', async () => {
        const draftResponse = await post(
            '/_vitehub/forms/post',
            {
                data: { title: 'Snapshot Cache Test', slug: 'snapshot-cache-test' },
                body: 'First intro paragraph.\n\n<!-- more -->\n\nSecond paragraph.',
            },
            admin,
        )
        expect(draftResponse.status, await draftResponse.clone().text()).toBe(201)
        const created = z
            .object({ id: z.string(), slug: z.string(), digest: z.string() })
            .parse(await draftResponse.json())

        await publishPostDraft(created)

        const detailRes = await fetch(`/api/posts/${created.slug}`)
        expect(detailRes.status).toBe(200)
        const detailEtag = detailRes.headers.get('etag')
        const detailCacheControl = detailRes.headers.get('cache-control')
        expect(detailEtag).toBeTruthy()
        expect(detailCacheControl).toContain('s-maxage=')
        const detailJson = z
            .object({
                document: z.object({ nodes: z.array(z.unknown()) }),
                games: z.record(z.string(), z.unknown()),
                description: z.string(),
            })
            .parse(await detailRes.json())
        expect(detailJson.document.nodes.length).toBeGreaterThan(0)
        expect(detailJson.description).toContain('First intro paragraph.')

        const detail304 = await fetch(`/api/posts/${created.slug}`, {
            headers: { 'if-none-match': detailEtag! },
        })
        expect(detail304.status).toBe(304)
        expect(await detail304.text()).toBe('')
        expect(detail304.headers.get('etag')).toBe(detailEtag)
        expect(detail304.headers.get('cache-control')).toBe(detailCacheControl)

        const cardsRes = await fetch('/api/posts/cards')
        expect(cardsRes.status).toBe(200)
        const cardsEtag = cardsRes.headers.get('etag')
        const cardsCacheControl = cardsRes.headers.get('cache-control')
        expect(cardsEtag).toBeTruthy()
        expect(cardsCacheControl).toContain('s-maxage=')
        const cardsJson = z
            .object({
                items: z.array(z.object({ id: z.string() })),
                games: z.record(z.string(), z.unknown()),
            })
            .parse(await cardsRes.json())
        expect(cardsJson.items.some((item) => item.id === created.id)).toBe(true)

        const cards304 = await fetch('/api/posts/cards', {
            headers: { 'if-none-match': cardsEtag! },
        })
        expect(cards304.status).toBe(304)
        expect(await cards304.text()).toBe('')
        expect(cards304.headers.get('etag')).toBe(cardsEtag)
        expect(cards304.headers.get('cache-control')).toBe(cardsCacheControl)

        const missingGameCards = await fetch('/api/posts/cards?game=nonexistent-game-slug')
        expect(missingGameCards.status).toBe(200)
        expect(await missingGameCards.json()).toEqual({ items: [], total: 0, games: {} })

        const updatedDraft = await post(
            '/_vitehub/forms/post',
            {
                id: created.id,
                data: { title: 'Snapshot Cache Updated', slug: created.slug },
                body: 'Updated intro paragraph.\n\n<!-- more -->\n\nUpdated body.',
            },
            admin,
        )
        expect(updatedDraft.status, await updatedDraft.clone().text()).toBe(201)
        const updated = z
            .object({ id: z.string(), digest: z.string() })
            .parse(await updatedDraft.json())
        await publishPostDraft(updated)

        const afterPublish = await fetch(`/api/posts/${created.slug}`, {
            headers: { 'if-none-match': detailEtag! },
        })
        expect(afterPublish.status).toBe(200)
        expect(afterPublish.headers.get('etag')).not.toBe(detailEtag)
        expect(await afterPublish.json()).toMatchObject({
            data: { title: 'Snapshot Cache Updated' },
            description: 'Updated intro paragraph.',
        })
    })

    test('renders Takumi OG image metadata and PNG image for post routes', async () => {
        const htmlRes = await fetch('/posts/snapshot-cache-test')
        expect(htmlRes.status).toBe(200)
        const html = await htmlRes.text()
        const metaMatch = html.match(/<meta\b[^>]*\bproperty=["']og:image["'][^>]*>/i)
        expect(
            metaMatch,
            'Expected og:image meta tag in /posts/snapshot-cache-test SSR HTML',
        ).toBeTruthy()

        const contentMatch = metaMatch![0].match(/\bcontent=["']([^"']+)["']/i)
        expect(contentMatch).toBeTruthy()
        const ogUrl = new URL(contentMatch![1]!, app.url)
        const ogRes = await fetch(`${ogUrl.pathname}${ogUrl.search}`)
        expect(ogRes.status, `Failed fetching OG image ${ogUrl.pathname}${ogUrl.search}`).toBe(200)
        expect(ogRes.headers.get('content-type')).toMatch(/^image\/png\b/u)
        const bytes = new Uint8Array(await ogRes.arrayBuffer())
        expect(bytes.length).toBeGreaterThan(100)
        expect(Array.from(bytes.slice(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47])
    })

    test.each(['/', '/arts', '/works', '/posts'])(
        'emits exactly one og:image meta tag on %s',
        async (path) => {
            const res = await fetch(path)
            expect(res.status).toBe(200)
            const html = await res.text()
            const tags = html.match(/<meta\b[^>]*\bproperty=["']og:image["'][^>]*>/giu) ?? []
            expect(tags, `Expected a single og:image on ${path}`).toHaveLength(1)
        },
    )

    test('enforces disabled routes, health check, security headers, and same-origin writes', async () => {
        expect((await fetch('/api/content/posts')).status).toBe(404)
        expect(
            (
                await fetch('/_vitehub/rpc', {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json',
                        origin: app.url.origin,
                    },
                    body: JSON.stringify({}),
                })
            ).status,
        ).toBe(404)

        const health = await fetch('/_vitehub/health')
        expect(health.status).toBe(200)
        expect(z.object({ ok: z.boolean() }).parse(await health.json()).ok).toBe(true)

        const home = await fetch('/')
        expect(home.status).toBe(200)
        expect(home.headers.get('x-frame-options')).toBe('DENY')
        expect(home.headers.get('permissions-policy')).toContain('camera=()')

        const crossOriginWrite = await fetch('/_vitehub/forms/post', {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                cookie: admin.cookie,
                origin: 'https://evil.example',
            },
            body: JSON.stringify({}),
        })
        expect(crossOriginWrite.status).toBe(403)
    })

    test('serves ViteHub content RSS, llms.txt, sitemap.md, markdown alternate, and MCP', async () => {
        const rss = await fetch('/rss.xml')
        expect(rss.status).toBe(200)
        const rssText = await rss.text()
        expect(rssText).toMatch(/<rss\b/u)
        expect(rssText).toContain('Snapshot Cache Updated')

        const llms = await fetch('/llms.txt')
        expect(llms.status).toBe(200)
        expect(await llms.text()).toContain('Liry24')

        const llmsFull = await fetch('/llms-full.txt')
        expect(llmsFull.status).toBe(200)
        expect(await llmsFull.text()).toContain('Snapshot Cache Updated')

        const sitemapMd = await fetch('/sitemap.md')
        expect(sitemapMd.status).toBe(200)
        expect(await sitemapMd.text()).toContain('/posts/snapshot-cache-test')

        const postMd = await fetch('/posts/snapshot-cache-test.md')
        expect(postMd.status).toBe(200)
        expect(await postMd.text()).toContain('# Snapshot Cache Updated')

        const mcp = await fetch('/mcp', {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                accept: 'application/json, text/event-stream',
            },
            body: JSON.stringify({
                jsonrpc: '2.0',
                id: 1,
                method: 'initialize',
                params: {
                    protocolVersion: '2025-11-25',
                    capabilities: {},
                    clientInfo: { name: 'test', version: '1.0.0' },
                },
            }),
        })
        expect(mcp.status).toBe(200)
        const mcpRaw = await mcp.text()
        const jsonPayload = mcpRaw.startsWith('{')
            ? mcpRaw
            : (mcpRaw
                  .split(/\r?\n/u)
                  .find((line) => line.startsWith('data:'))
                  ?.slice(5)
                  .trim() ?? '')
        const mcpResult = z
            .object({
                result: z.object({ serverInfo: z.object({ name: z.string() }) }),
            })
            .parse(JSON.parse(jsonPayload))
        expect(mcpResult.result.serverInfo.name).toBe('liry24.com')
    })

    test('draft preview cookie reveals unpublished drafts with private no-store headers until disabled', async () => {
        await savePostDraft({ title: 'Draft Preview Only', slug: 'draft-preview-only' })

        expect((await fetch('/posts/draft-preview-only')).status).toBe(404)
        expect((await fetch('/api/posts/draft-preview-only')).status).toBe(404)

        const enabled = await post('/api/admin/preview', {}, admin)
        expect(enabled.status).toBe(200)
        const setCookie =
            enabled.headers
                .getSetCookie()
                .find((cookie) => cookie.startsWith('vitehub-content-preview=')) ??
            enabled.headers.get('set-cookie')
        expect(setCookie).toBeTruthy()
        const cookiePair = setCookie!.split(';')[0]!

        const previewHtml = await fetch('/posts/draft-preview-only', {
            headers: { cookie: cookiePair },
        })
        expect(previewHtml.status).toBe(200)
        expect(previewHtml.headers.get('cache-control')).toContain('no-store')
        expect(await previewHtml.text()).toContain('Draft Preview Only')

        const previewApi = await fetch('/api/posts/draft-preview-only', {
            headers: { cookie: cookiePair },
        })
        expect(previewApi.status).toBe(200)
        expect(previewApi.headers.get('cache-control')).toBe('private, no-store')

        const disabled = await fetch('/api/admin/preview', {
            method: 'DELETE',
            headers: {
                cookie: `${admin.cookie}; ${cookiePair}`,
                origin: app.url.origin,
            },
        })
        expect(disabled.status).toBe(200)

        expect((await fetch('/posts/draft-preview-only')).status).toBe(404)
    })

    test('content edit leases block conflicting saves with 409 and allow them after release', async () => {
        const created = await savePostDraft({ title: 'Lease Initial', slug: 'lease-conflict-post' })
        const sessionA = '11111111-1111-4111-8111-111111111111'
        const sessionB = '22222222-2222-4222-8222-222222222222'
        const leaseStateSchema = z.object({ editing: z.boolean() })

        const acquireA = await post(
            `/api/admin/content/posts/${created.id}/session`,
            { action: 'acquire', session: sessionA },
            admin,
        )
        expect(acquireA.status).toBe(200)
        expect(leaseStateSchema.parse(await acquireA.json()).editing).toBe(true)

        const blockedB = await post(
            '/_vitehub/forms/post',
            {
                id: created.id,
                leaseSession: sessionB,
                data: { title: 'Blocked Save', slug: created.slug },
                body: 'Blocked',
            },
            admin,
        )
        expect(blockedB.status).toBe(409)

        const allowedA = await post(
            '/_vitehub/forms/post',
            {
                id: created.id,
                leaseSession: sessionA,
                data: { title: 'Allowed Save', slug: created.slug },
                body: 'Allowed',
            },
            admin,
        )
        expect(allowedA.status).toBe(201)

        const releaseA = await post(
            `/api/admin/content/posts/${created.id}/session`,
            { action: 'release', session: sessionA },
            admin,
        )
        expect(releaseA.status).toBe(200)
        expect(z.object({ released: z.boolean() }).parse(await releaseA.json()).released).toBe(true)

        const acquireB = await post(
            `/api/admin/content/posts/${created.id}/session`,
            { action: 'acquire', session: sessionB },
            admin,
        )
        expect(acquireB.status).toBe(200)
        expect(leaseStateSchema.parse(await acquireB.json()).editing).toBe(true)

        const allowedB = await post(
            '/_vitehub/forms/post',
            {
                id: created.id,
                leaseSession: sessionB,
                data: { title: 'Save After Release', slug: created.slug },
                body: 'After release',
            },
            admin,
        )
        expect(allowedB.status).toBe(201)

        await post(
            `/api/admin/content/posts/${created.id}/session`,
            { action: 'release', session: sessionB },
            admin,
        )
    })

    test('content edit leases gate publish/schedule slug writes and deletes with 409', async () => {
        const created = await savePostDraft({ title: 'Lease Schedule Post' })
        const sessionA = '33333333-3333-4333-8333-333333333333'
        const sessionB = '44444444-4444-4444-8444-444444444444'
        const futureAt = new Date(Date.now() + 86_400_000).toISOString()

        const acquireA = await post(
            `/api/admin/content/posts/${created.id}/session`,
            { action: 'acquire', session: sessionA },
            admin,
        )
        expect(acquireA.status).toBe(200)
        expect(z.object({ editing: z.boolean() }).parse(await acquireA.json()).editing).toBe(true)

        const blockedOmitted = await post(
            '/api/admin/content/publish',
            { action: 'schedule', collection: 'posts', id: created.id, at: futureAt },
            admin,
        )
        expect(blockedOmitted.status).toBe(409)

        const blockedB = await post(
            '/api/admin/content/publish',
            {
                action: 'schedule',
                collection: 'posts',
                id: created.id,
                at: futureAt,
                leaseSession: sessionB,
            },
            admin,
        )
        expect(blockedB.status).toBe(409)

        const blockedDelete = await fetch(`/api/admin/content/posts/${created.id}`, {
            method: 'DELETE',
            headers: {
                ...admin,
                origin: app.url.origin,
            },
        })
        expect(blockedDelete.status).toBe(409)

        const allowedA = await post(
            '/api/admin/content/publish',
            {
                action: 'schedule',
                collection: 'posts',
                id: created.id,
                at: futureAt,
                leaseSession: sessionA,
            },
            admin,
        )
        expect(allowedA.status, await allowedA.clone().text()).toBe(200)
        const scheduled = z.object({ schedule: scheduleSchema }).parse(await allowedA.json())

        const unscheduled = await post(
            '/api/admin/content/publish',
            { action: 'unschedule', scheduleId: scheduled.schedule.id },
            admin,
        )
        expect(unscheduled.status).toBe(200)

        const releaseA = await post(
            `/api/admin/content/posts/${created.id}/session`,
            { action: 'release', session: sessionA },
            admin,
        )
        expect(releaseA.status).toBe(200)

        const allowedDelete = await fetch(`/api/admin/content/posts/${created.id}`, {
            method: 'DELETE',
            headers: {
                ...admin,
                origin: app.url.origin,
            },
        })
        expect(allowedDelete.status).toBe(200)
    })
})
