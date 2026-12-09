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
    const lowerTag = tag.toLowerCase()
    return Object.fromEntries(
        Object.entries(attrs).filter(
            ([name, value]) =>
                proseAttributes.has(name) ||
                /^(aria|data)-[\w-]+$/.test(name) ||
                (name === 'tabindex' && lowerTag === 'img' && value === '0') ||
                (name === 'lines' && lowerTag === 'pre' && typeof value === 'boolean') ||
                (name === 'anchor' && /^h[1-6]$/.test(lowerTag) && typeof value === 'object') ||
                (name === 'style' &&
                    ['th', 'td'].includes(lowerTag) &&
                    /^text-align:(left|center|right)$/.test(String(value))) ||
                ([':checked', ':disabled', ':open', ':reversed'].includes(name) &&
                    (value === 'true' || value === 'false')),
        ),
    )
}

export function normalizeGameMentionNode(node: Node) {
    if (typeof node === 'string' || node[0] === null || node[0].toLowerCase() !== 'game-mention')
        return

    const slug = node[1].slug
    if (typeof slug === 'string' && gameSlugPattern.test(slug)) {
        node[0] = 'game-mention'
        node[1] = { slug }
        node.splice(2, node.length - 2, slug)
        return
    }

    node[0] = 'span'
    node[1] = {}
    node.splice(2, node.length - 2, typeof slug === 'string' ? slug : '')
}

export function sanitizePostNodes(
    nodes: Array<Node>,
    sanitizeAttrs: (lowerTag: string, attrs: ElementNodeAttributes) => ElementNodeAttributes,
) {
    for (const node of nodes) {
        if (typeof node === 'string' || node[0] === null) continue

        const [tag, attrs, ...children] = node
        const lowerTag = tag.toLowerCase()
        if (lowerTag === 'game-mention') {
            normalizeGameMentionNode(node)
            continue
        }
        node[1] = sanitizeAttrs(lowerTag, attrs)
        sanitizePostNodes(children, sanitizeAttrs)
    }
}

export function createPostSanitizePlugin(options: {
    name?: string
    allowedTags: ReadonlyArray<string>
    markdownItPlugins?: ComarkPlugin['markdownItPlugins']
    sanitizeAttrs?: (lowerTag: string, attrs: ElementNodeAttributes) => ElementNodeAttributes
}): ComarkPlugin {
    const baseSecurity = security({
        allowedTags: [...options.allowedTags],
        allowedProtocols: ['http', 'https', 'mailto'],
        allowDataImages: false,
    })
    const sanitizeAttrs = options.sanitizeAttrs ?? sanitizeProseNodeAttrs
    const plugin: ComarkPlugin = {
        ...baseSecurity,
        async post(state) {
            await baseSecurity.post?.(state)
            sanitizePostNodes(state.tree.nodes, sanitizeAttrs)
        },
    }
    if (options.name) plugin.name = options.name
    if (options.markdownItPlugins) plugin.markdownItPlugins = options.markdownItPlugins
    return plugin
}

// Posts allow prose HTML and the game mention component.
export const postMarkdownSecurity: ComarkPlugin = createPostSanitizePlugin({
    allowedTags: ['game-mention', ...proseTags],
    markdownItPlugins: [gameMentionRule],
})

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
