import { expect, test, vi } from 'vitest'

test('uses a 5000ms auto-rotation interval', () => {
    expect(HOME_ART_SHOWCASE_INTERVAL_MS).toBe(5000)
})

test('generates same-origin responsive srcset and sizes with scale-down height cap for Cloudflare images', () => {
    const config = useRuntimeConfig()
    config.public.siteUrl = 'https://liry24.com'
    config.public.imagesDomain = 'https://images.liry24.com'

    const reference: MediaReference = { pathname: 'artwork/sample.png' }
    const calls: Array<{ src: string; modifiers: ShowcaseImageModifiers }> = []

    const resolved = resolveSameOriginShowcaseImage(
        reference,
        (src, modifiers) => {
            calls.push({ src, modifiers })
            return `https://liry24.com/cdn-cgi/image/w=${modifiers.width},h=${modifiers.height},fit=${modifiers.fit},f=${modifiers.format},q=${modifiers.quality}/${src}`
        },
        'https://liry24.com',
    )

    expect(calls).toHaveLength(4)
    for (const call of calls) {
        expect(call.src).toBe('https://images.liry24.com/artwork/sample.png')
        expect(call.modifiers).toMatchObject({
            height: 2048,
            fit: 'scale-down',
            format: 'webp',
            quality: 80,
        })
    }

    expect(resolved.src).toBe(
        'https://liry24.com/cdn-cgi/image/w=1080,h=2048,fit=scale-down,f=webp,q=80/https://images.liry24.com/artwork/sample.png',
    )
    expect(resolved.sizes).toBe('(max-width: 1023px) 100vw, min(44vw, 736px)')
    expect(resolved.srcset).toBe(
        [
            'https://liry24.com/cdn-cgi/image/w=480,h=2048,fit=scale-down,f=webp,q=80/https://images.liry24.com/artwork/sample.png 480w',
            'https://liry24.com/cdn-cgi/image/w=768,h=2048,fit=scale-down,f=webp,q=80/https://images.liry24.com/artwork/sample.png 768w',
            'https://liry24.com/cdn-cgi/image/w=1080,h=2048,fit=scale-down,f=webp,q=80/https://images.liry24.com/artwork/sample.png 1080w',
            'https://liry24.com/cdn-cgi/image/w=1440,h=2048,fit=scale-down,f=webp,q=80/https://images.liry24.com/artwork/sample.png 1440w',
        ].join(', '),
    )
})

test('omits srcset and sizes when the provider returns a single identity URL', () => {
    const config = useRuntimeConfig()
    config.public.siteUrl = ''
    config.public.imagesDomain = ''

    const reference: MediaReference = { pathname: '作品/sample.png' }
    const resolver = vi.fn((src: string) => src)

    const resolved = resolveSameOriginShowcaseImage(reference, resolver, 'http://127.0.0.1:3000')

    expect(resolved).toEqual({
        src: '/media/%E4%BD%9C%E5%93%81/sample.png',
    })
})

test('falls back to sameOriginMediaUrl when resolved URLs are cross-origin, and accepts relative /cdn-cgi paths', () => {
    const config = useRuntimeConfig()
    config.public.siteUrl = 'https://liry24.com'
    config.public.imagesDomain = 'https://images.liry24.com'

    const reference: MediaReference = { pathname: 'artwork/sample.png' }

    const crossOriginResolved = resolveSameOriginShowcaseImage(
        reference,
        (src) => src,
        'https://liry24.com',
    )
    expect(crossOriginResolved).toEqual({
        src: '/media/artwork/sample.png',
    })

    const relativeResolved = resolveSameOriginShowcaseImage(
        reference,
        (src, modifiers) =>
            `/cdn-cgi/image/w=${modifiers.width},h=${modifiers.height},fit=${modifiers.fit},f=${modifiers.format},q=${modifiers.quality}/${src}`,
        'https://liry24.com',
    )
    expect(relativeResolved.src).toBe(
        '/cdn-cgi/image/w=1080,h=2048,fit=scale-down,f=webp,q=80/https://images.liry24.com/artwork/sample.png',
    )
    expect(relativeResolved.sizes).toBe('(max-width: 1023px) 100vw, min(44vw, 736px)')
    expect(relativeResolved.srcset).toContain('480w')
    expect(relativeResolved.srcset).toContain('1440w')
})
