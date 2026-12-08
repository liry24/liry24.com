import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { isMainThread } from 'node:worker_threads'

import { defineNuxtConfig } from 'nuxt/config'
import { parseURL } from 'ufo'
import viteHub from 'vite-hub/nuxt'

import { developmentServerEnv, serverEnv } from './env.ts'
import { liriaIconCollection } from './layers/icons/liria.ts'

const appEnv =
    process.env.APP_ENV || (process.env.WORKERS_CI_BRANCH === 'main' ? 'production' : undefined)
const isPreview = appEnv !== 'production'
const previewSiteUrl = 'https://dev-liry24-com.liry.workers.dev'
const baseURL =
    process.env.NUXT_PUBLIC_SITE_URL || (isPreview ? previewSiteUrl : 'https://liry24.com')
const imagesDomain = isPreview ? baseURL : 'https://images.liry24.com'
const igdbClientId = process.env.IGDB_CLIENT_ID || '907z6pjakj7oiu1oyqhnepvktcw10p'
const cacheNamespaceId = '7eea3a5a0f2f468397b8e6c5ea2791e8'
const title = 'Liry24'
const diagnostics = process.env.NUXT_DIAGNOSTICS === '1'
const isModelOrWasmAsset = (file: string | undefined) =>
    Boolean(file && /\.(?:onnx|wasm)$/iu.test(file))
let localAdmin = { origin: '', secret: '' }

export default defineNuxtConfig({
    compatibilityDate: '2026-10-13',

    future: { compatibilityVersion: 5 },

    devtools: { enabled: true, timeline: { enabled: false } },

    a11y: { enabled: false },

    css: [
        '~/assets/css/main.css',
        '~/assets/css/cursor.css',
        '~/assets/css/sentence.css',
        '~/assets/css/squircle.css',
    ],

    imports: { presets: [{ from: 'cn', imports: ['cn'] }] },

    modules: [
        '@nuxt/fonts',
        '@nuxt/ui',
        '@liry24/ui/nuxt',
        '@comark/vue',
        viteHub,
        '@nuxt/image',
        '@vueuse/nuxt',
        '@nuxt/a11y',
        'nuxt-site-config',
        '@nuxtjs/sitemap',
        '@nuxtjs/robots',
        'nuxt-schema-org',
        'nuxt-og-image',
        'nuxt-seo-utils',
    ],

    vitehub: {
        host: 'cloudflare',
        name: 'liry24-com',
        auth: true,
        sameOriginWrites: true,
        security: {
            maxBodySize: '12mb',
            headers: {
                'X-Frame-Options': 'DENY',
                'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
            },
        },
        health: true,
        rateLimit: { driver: 'cloudflare-binding', namespace: 'liry24-com' },
        env: { prefix: false, server: serverEnv },
        database: {
            driver: 'cloudflare',
            binding: 'DB',
            databaseName: 'liry24-com',
            databaseId: '227d818f-cd40-4fca-9710-b57273be94ca',
            previewDatabaseId: '3c7c6179-12d0-4108-9eea-b3e20d394cef',
            readReplication: true,
        },
        // Nitro's cache lives in the default KV store under the `nitro-cache:` prefix, so cache
        // listing and clearing never reach the other keys of the CACHE namespace.
        cache: { driver: 'kv' },
        // The CACHE namespace. @liry24/igdb keeps Twitch tokens here (outside `nitro-cache:`)
        // across isolates.
        kv: {
            driver: 'cloudflare',
            binding: 'CACHE',
            namespaceId: cacheNamespaceId,
        },
        blob: { serve: { access: 'public', route: '/media' } },
        schedule: {
            providerOutput: process.env.LIRY24_DISABLE_CRON === 'true' ? false : 'nitro',
        },
        observability: {
            service: 'liry24-com',
            browserErrors: true,
            evlog: {
                minLevel: 'info',
                exclude: [
                    '/_nuxt/**',
                    '/favicon.ico',
                    '/robots.txt',
                    '/sitemap.xml',
                    '/media/**',
                    '/_vitehub/health',
                ],
                sampling: {
                    rates: {
                        debug: 0,
                        info: 1,
                        warn: 100,
                        error: 100,
                    },
                    keep: [
                        { status: 500 },
                        { duration: 2000 },
                        { path: '/api/admin/**' },
                        { path: '/_vitehub/agents/**' },
                    ],
                },
            },
        },
        agent: {
            invocations: 'database',
        },
    },

    extends: ['~~/layers/icons'],

    components: [
        { path: '~/components/public' },
        { path: '~/components/admin', prefix: 'Admin' },
        { path: '~/components/OgImage', prefix: 'OgImage' },
    ],

    experimental: {
        viewTransition: true,
        sharedPrerenderData: true,
        crossOriginPrefetch: true,
        extractAsyncDataHandlers: true,
        typescriptPlugin: true,
        nitroAutoImports: true,
        prefetchPreloadTags: true,
    },

    hooks: {
        'build:manifest'(manifest) {
            for (const entry of Object.values(manifest)) {
                if (isModelOrWasmAsset(entry.file)) {
                    entry.prefetch = false
                    entry.preload = false
                }
                if (entry.assets?.length)
                    entry.assets = entry.assets.filter((asset) => !isModelOrWasmAsset(asset))
            }
        },
    },

    vite: {
        resolve: {
            alias: {
                'onnxruntime-web/webgpu': fileURLToPath(
                    new URL('./app/shims/ort-webgpu-disabled.ts', import.meta.url),
                ),
            },
        },
        optimizeDeps: {
            noDiscovery: true,
            exclude: ['img-auto-parallax', 'onnxruntime-web', 'onnxruntime-web/wasm'],
            include: [
                '@unhead/schema-org/vue',
                '@comark/vue',
                'comark-ui/vue/lazy',
                '@yeger/vue-masonry-wall',
                '@tanstack/charts',
                '@tanstack/charts/vue',
                '@tanstack/charts/scales/band',
                '@tanstack/charts/scales/linear',
                '@tanstack/charts/scales/ordinal',
                '@tanstack/charts/scales/point',
                '@tanstack/charts/crosshair',
                '@tanstack/charts/mark/decorative',
                '@tanstack/charts/polar',
                '@lucasmarkes/hairline',
                'cn',
            ],
        },
    },

    runtimeConfig: {
        localAdmin: { origin: '', secret: '' },
        public: {
            siteUrl: baseURL,
            imagesDomain,
            preview: isPreview,
        },
    },

    routeRules: {
        '/': { swr: 300 },
        '/arts/**': { swr: 300 },
        '/works/**': { swr: 300 },
        '/posts/**': { swr: 300 },
        '/admin/**': {
            appMiddleware: 'admin',
            appLayout: 'admin',
            headers: { 'cache-control': 'private, no-store' },
        },
    },

    nitro: {
        compressPublicAssets: true,
        experimental: { asyncContext: true },
        cloudflare: {
            wrangler: {
                observability: {
                    enabled: true,
                    redact_query_string: true,
                    logs: {
                        enabled: true,
                        invocation_logs: false,
                        head_sampling_rate: 1,
                    },
                    traces: {
                        enabled: false,
                    },
                    issues: {
                        enabled: false,
                    },
                },
                vars: {
                    APP_ENV: appEnv || 'production',
                    VITEHUB_PUBLIC_URL: baseURL,
                    LIRY24_POST_PUBLISH_AI: isPreview
                        ? 'false'
                        : (process.env.LIRY24_POST_PUBLISH_AI ?? 'true'),
                    IGDB_CLIENT_ID: igdbClientId,
                },
                routes: [
                    {
                        pattern: 'liry24.com',
                        custom_domain: true,
                    },
                ],
                workers_dev: false,
                preview_urls: true,
                previews: {
                    vars: {
                        APP_ENV: 'dev',
                        VITEHUB_PUBLIC_URL: previewSiteUrl,
                        LIRY24_POST_PUBLISH_AI: 'false',
                        IGDB_CLIENT_ID: igdbClientId,
                        NUXT_PUBLIC_SITE_URL: previewSiteUrl,
                        NUXT_PUBLIC_IMAGES_DOMAIN: previewSiteUrl,
                    },
                    d1_databases: [
                        {
                            binding: 'DB',
                            database_name: 'liry24-com-dev',
                            database_id: '3c7c6179-12d0-4108-9eea-b3e20d394cef',
                        },
                    ],
                    r2_buckets: [
                        {
                            binding: 'STORAGE',
                            bucket_name: 'liry24-com-dev-storage',
                        },
                    ],
                    kv_namespaces: [
                        {
                            binding: 'CACHE',
                            id: '91926a8efa064e34a0de59c3c3ea7607',
                        },
                    ],
                    durable_objects: {
                        bindings: [
                            {
                                name: 'CHAT_STATE',
                                class_name: 'ViteHubAgentStateDO',
                            },
                            {
                                name: 'VITEHUB_RATE_LIMIT',
                                class_name: 'ViteHubRateLimit',
                            },
                        ],
                    },
                    ratelimits: [
                        {
                            name: 'RATE_LIMIT_61646D696E49676462536561726368',
                            namespace_id: '2603179276',
                            simple: { limit: 60, period: 60 },
                        },
                        {
                            name: 'RATE_LIMIT_61646D696E4D6564696155706C6F6164',
                            namespace_id: '3715064791',
                            simple: { limit: 60, period: 60 },
                        },
                        {
                            name: 'RATE_LIMIT_617661746172',
                            namespace_id: '340028314',
                            simple: { limit: 60, period: 60 },
                        },
                    ],
                },
            },
        },
        prerender: {
            crawlLinks: false,
            failOnError: true,
        },
    },

    vue: {
        compilerOptions: {
            isCustomElement: (tag) => tag === 'img-auto-parallax',
        },
    },

    typescript: {
        tsConfig: {
            compilerOptions: {
                noUncheckedIndexedAccess: true,
            },
        },
    },

    app: {
        viewTransition: false,
        pageTransition: { name: 'page', mode: 'out-in' },
        layoutTransition: { name: 'page', mode: 'out-in' },
        head: {
            title,
            titleTemplate: '%s | Liry24',
            htmlAttrs: { prefix: 'og: https://ogp.me/ns#' },
            link: [{ rel: 'icon', href: '/favicon.ico' }],
        },
    },

    liryUi: { css: false },

    fonts: {
        defaults: { weights: [100, 200, 300, 400, 500, 600, 700, 800, 900] },
        families: [
            {
                name: 'Inter',
                weights: [100, 200, 300, 400, 500, 600, 700, 800],
                provider: 'google',
                preload: true,
                global: true,
            },
            {
                name: 'Geist',
                weights: [100, 200, 400, 700, 800],
                provider: 'google',
                preload: false,
                global: true,
            },
            {
                name: 'Geist Mono',
                weights: [300, 400, 500, 700],
                styles: ['normal'],
                provider: 'google',
                preload: true,
                global: true,
            },
            {
                name: 'Noto Sans JP',
                weights: [400, 700],
                provider: 'google',
                preload: false,
                global: false,
            },
            {
                name: 'Instrument Serif',
                weights: [400],
                styles: ['normal', 'italic'],
                provider: 'google',
                preload: true,
                global: true,
            },
        ],
    },

    site: {
        url: baseURL,
        name: title,
    },

    ui: {
        fonts: false,
        experimental: { componentDetection: true },
    },

    icon: {
        clientBundle: {
            icons: [
                'mingcute:sun-fill',
                'mingcute:moon-fill',
                'mingcute:pad-line',
                'mingcute:cellphone-line',
                'mingcute:computer-line',
            ],
            scan: true,
            includeCustomCollections: true,
        },
        serverBundle: {
            collections: [liriaIconCollection],
        },
    },

    sitemap: {
        exclude: ['/admin', '/admin/**'],
        sources: ['/api/sitemap/posts'],
    },

    robots: {
        disallow: ['/admin', '/api/admin', '/_vitehub'],
    },

    $development: {
        devServer: { host: '127.0.0.1' },
        hooks: {
            listen(server, listener: unknown) {
                const address = server.address()
                if (address && typeof address === 'object') {
                    const host = address.address === '::1' ? '[::1]' : address.address
                    if (host === '127.0.0.1' || host === '[::1]') {
                        const https =
                            listener && typeof listener === 'object' && 'https' in listener
                                ? listener.https
                                : false
                        const protocol = https ? 'https' : 'http'
                        localAdmin = {
                            origin: new URL(`${protocol}://${host}:${address.port}`).origin,
                            secret: randomBytes(32).toString('hex'),
                        }
                        return
                    }
                }
                localAdmin = { origin: '', secret: '' }
            },
            async 'nitro:build:before'(nitro) {
                nitro.options.runtimeConfig.localAdmin = localAdmin

                if (
                    nitro.options.dev &&
                    process.platform === 'win32' &&
                    process.arch === 'x64' &&
                    isMainThread &&
                    !process.versions.bun
                ) {
                    // Keep libSQL loaded while Nitro replaces its worker threads.
                    await import('libsql')
                }
            },
        },
        modules: diagnostics ? ['@nuxt/hints'] : [],
        a11y: { enabled: diagnostics },
        devtools: { timeline: { enabled: diagnostics } },
        vite: { warmupEntry: false },
        image: { provider: 'none' },
        runtimeConfig: { public: { siteUrl: '', imagesDomain: '' } },
        vitehub: {
            blob: { driver: 'fs' },
            env: { prefix: false, server: developmentServerEnv },
            logs: true,
        },
    },

    $production: {
        vitehub: {
            console: false,
            blob: { driver: 'cloudflare', binding: 'STORAGE', bucketName: 'liry24-com' },
        },
        image: {
            provider: isPreview ? 'none' : 'cloudflare',
            cloudflare: { baseURL },
            domains: (() => {
                const host = parseURL(imagesDomain).host
                return host ? [host] : []
            })(),
        },
    },
})
