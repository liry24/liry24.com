import { expect, test } from 'vitest'

import { socialSlug } from '../shared/utils/socials'

test('social redirects preserve ordinary segments and reserve app routes', () => {
    for (const slug of ['github', 'My_Profile', '日本語']) expect(socialSlug(slug)).toBe(true)

    for (const slug of [
        '',
        '.',
        '..',
        'posts',
        'ADMIN',
        'cdn-cgi',
        'CDN-CGI',
        '_nuxt',
        'api',
        'rss.xml',
        'sitemap.md',
        'mcp',
        'index.md',
        'llms.txt',
        'nested/path',
        String.raw`a\b`,
        'a?b',
        'a#b',
        'a\nb',
        'a\u007fb',
        'a\u00a0b',
        'a\u200bb',
    ])
        expect(socialSlug(slug)).toBe(false)
})
