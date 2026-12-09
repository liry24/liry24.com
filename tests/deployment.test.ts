import { afterEach, expect, test, vi } from 'vitest'

afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
})

test.each([
    ['main', false, 'production', 'https://liry24.com', 'https://images.liry24.com'],
    [
        'dev',
        true,
        'dev',
        'https://dev-liry24-com.liry.workers.dev',
        'https://dev-liry24-com.liry.workers.dev',
    ],
])(
    'Workers Builds selects the public deployment for branch %s without APP_ENV',
    async (branch, preview, expectedAppEnv, siteUrl, imagesDomain) => {
        vi.stubEnv('APP_ENV', '')
        vi.stubEnv('NUXT_PUBLIC_SITE_URL', '')
        vi.stubEnv('NUXT_PUBLIC_IMAGES_DOMAIN', '')
        vi.stubEnv('WORKERS_CI_BRANCH', branch)
        vi.stubEnv('LIRY24_POST_PUBLISH_AI', undefined)

        const { default: config } = await import('../nuxt.config')
        expect(config.runtimeConfig).toMatchObject({
            public: { siteUrl, imagesDomain },
        })
        // The generated Wrangler bindings look the same either way, so check that Nitro's cache
        // stays a prefix of the default KV store instead of the whole CACHE namespace.
        expect(config.vitehub).toMatchObject({
            cache: { driver: 'kv' },
            kv: { driver: 'cloudflare', binding: 'CACHE' },
        })
        expect(config.nitro?.cloudflare?.wrangler).toMatchObject({
            vars: {
                APP_ENV: expectedAppEnv,
                VITEHUB_PUBLIC_URL: siteUrl,
                LIRY24_POST_PUBLISH_AI: preview ? 'false' : 'true',
            },
            previews: {
                vars: {
                    APP_ENV: 'dev',
                    VITEHUB_PUBLIC_URL: 'https://dev-liry24-com.liry.workers.dev',
                    LIRY24_POST_PUBLISH_AI: 'false',
                },
            },
        })
    },
)

test('NUXT_PUBLIC_IMAGES_DOMAIN overrides the default images domain at build time', async () => {
    vi.stubEnv('APP_ENV', 'production')
    vi.stubEnv('NUXT_PUBLIC_SITE_URL', 'https://liry24.com')
    vi.stubEnv('NUXT_PUBLIC_IMAGES_DOMAIN', 'https://cdn.example.com')

    const { default: config } = await import('../nuxt.config')
    expect(config.runtimeConfig).toMatchObject({
        public: { imagesDomain: 'https://cdn.example.com' },
    })
    expect(config.$production?.image).toMatchObject({
        domains: ['cdn.example.com'],
    })
})
