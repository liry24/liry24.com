const reserved = new Set([
    'admin',
    'api',
    'cdn-cgi',
    'login',
    'arts',
    'works',
    'posts',
    'media',
    'avatar.png',
    'avatar.jpg',
    'avatar.jpeg',
    'avatar.webp',
    'favicon.ico',
    'robots.txt',
    'sitemap.xml',
    'sitemap.md',
    'rss.xml',
    'llms.txt',
    'llms-full.txt',
    'index.md',
    'mcp',
])

const controlOrWhitespacePattern = /\p{C}|\p{White_Space}/u

export const socialSlug = (value: string) =>
    value.length > 0 &&
    value.length <= 200 &&
    !controlOrWhitespacePattern.test(value) &&
    !/[\\/#?]/u.test(value) &&
    !value.startsWith('_') &&
    !['.', '..'].includes(value) &&
    !reserved.has(value.toLowerCase())
