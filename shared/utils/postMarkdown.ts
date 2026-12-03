import type { ComarkPlugin, ElementNodeAttributes, Node } from 'comark'
import security from 'comark/plugins/security'

import type { PostRenderedDocument } from '../types/content.js'
import { gameMentionRule } from './gameMentions.js'
import { gameSlugPattern } from './games.js'

export const proseTags = [
    'p',
    'br',
    'hr',
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'a',
    'img',
    'strong',
    'em',
    's',
    'del',
    'code',
    'pre',
    'blockquote',
    'ul',
    'ol',
    'li',
    'input',
    'table',
    'thead',
    'tbody',
    'tr',
    'th',
    'td',
    'div',
    'span',
    'details',
    'summary',
    'sub',
    'sup',
    'kbd',
    'mark',
] as const

export const proseTagSet = new Set<string>(proseTags)

// Posts allow prose HTML and the game mention component.
const proseSecurity = security({
    allowedTags: ['game-mention', ...proseTags],
    allowedProtocols: ['http', 'https', 'mailto'],
    allowDataImages: false,
})

const proseAttributes = new Set([
    'id',
    'class',
    'title',
    'lang',
    'dir',
    'role',
    'href',
    'target',
    'rel',
    'src',
    'alt',
    'width',
    'height',
    'loading',
    'decoding',
    'start',
    'reversed',
    'type',
    'checked',
    'disabled',
    'value',
    'open',
    'colspan',
    'rowspan',
    'scope',
    'align',
    'code',
    'language',
    'filename',
    'highlights',
    'meta',
])

export function sanitizeProseNodeAttrs(
    tag: string,
    attrs: ElementNodeAttributes,
): ElementNodeAttributes {
    return Object.fromEntries(
        Object.entries(attrs).filter(
            ([name, value]) =>
                proseAttributes.has(name) ||
                /^(aria|data)-[\w-]+$/.test(name) ||
                (name === 'tabindex' && tag === 'img' && value === '0') ||
                (name === 'lines' && tag === 'pre' && typeof value === 'boolean') ||
                (name === 'anchor' && /^h[1-6]$/.test(tag) && typeof value === 'object') ||
                (name === 'style' &&
                    ['th', 'td'].includes(tag) &&
                    /^text-align:(left|center|right)$/.test(String(value))) ||
                ([':checked', ':disabled', ':open', ':reversed'].includes(name) &&
                    (value === 'true' || value === 'false')),
        ),
    )
}

export function normalizeGameMentionNode(node: Node) {
    if (typeof node === 'string' || node[0] !== 'game-mention') return

    const slug = node[1].slug
    node[1] = typeof slug === 'string' && gameSlugPattern.test(slug) ? { slug } : {}
    node.splice(2, node.length - 2, typeof slug === 'string' ? slug : '')
}

export const postMarkdownSecurity: ComarkPlugin = {
    ...proseSecurity,
    markdownItPlugins: [gameMentionRule],
    async post(state) {
        await proseSecurity.post?.(state)
        // Prose components consume props such as to/as/copy after URL/tag validation.
        // Accept prose attributes only; arbitrary bindings can also resolve after validation.
        const filter = (nodes: Array<Node>) => {
            for (const node of nodes) {
                if (typeof node === 'string' || node[0] === null) continue

                if (node[0] === 'game-mention') {
                    normalizeGameMentionNode(node)
                    continue
                }
                const [tag, attrs, ...children] = node
                node[1] = sanitizeProseNodeAttrs(tag, attrs)
                filter(children)
            }
        }
        filter(state.tree.nodes)
    },
}

function isStringRecord(value: unknown): value is Record<string, string> {
    return (
        typeof value === 'object' &&
        value !== null &&
        !Array.isArray(value) &&
        Object.values(value).every((entry) => typeof entry === 'string')
    )
}

export function toPostRenderedDocument(tree: {
    nodes: Array<Node>
    meta?: {
        issues?: unknown
        issueRules?: unknown
        readingTime?: unknown
    }
}): PostRenderedDocument {
    const meta = tree.meta
    const issues = Array.isArray(meta?.issues)
        ? meta.issues.filter((issue): issue is string => typeof issue === 'string')
        : []
    const issueRules = isStringRecord(meta?.issueRules) ? meta.issueRules : undefined
    const readingTime =
        meta?.readingTime &&
        typeof meta.readingTime === 'object' &&
        'words' in meta.readingTime &&
        'minutes' in meta.readingTime &&
        typeof meta.readingTime.words === 'number' &&
        typeof meta.readingTime.minutes === 'number'
            ? { words: meta.readingTime.words, minutes: meta.readingTime.minutes }
            : undefined

    const renderedMeta: PostRenderedDocument['meta'] = {}
    if (issues.length) renderedMeta.issues = issues
    if (issueRules && Object.keys(issueRules).length) renderedMeta.issueRules = issueRules
    if (readingTime) renderedMeta.readingTime = readingTime

    return {
        nodes: tree.nodes,
        frontmatter: {},
        meta: renderedMeta,
    }
}
