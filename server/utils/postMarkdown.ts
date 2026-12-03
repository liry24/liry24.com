import type { ComarkPlugin, ElementNodeAttributes, Node } from 'comark'
import type { ComponentInfo, PresetOptions } from 'comark-ui'
import { componentInfo } from 'comark-ui'
import comarkUi from 'comark-ui/vue'
import security from 'comark/plugins/security'

const forbiddenDynamicAttrs = new Set(['as', ':as', ':to', ':copy', ':href', ':src'])

function isSafeComponentDestination(value: unknown): boolean {
    if (typeof value !== 'string') return false

    const trimmed = value.trim()
    if (!trimmed) return false

    if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true

    if (trimmed.startsWith('#')) return true

    try {
        const parsed = new URL(trimmed)
        return ['http:', 'https:', 'mailto:'].includes(parsed.protocol)
    } catch {
        return false
    }
}

export const postComarkPresetOptions: PresetOptions = {
    include: false,
    annotate: false,
    comments: false,
    diff: false,
    quiz: false,
    diagrams: false,
    typeset: false,
    motion: false,
    properties: { top: false },
    chips: { download: false },
    badge: { download: false },
    social: { fetch: false },
    mermaid: { maxDiagrams: 10, maxSource: 20_000 },
    cjk: true,
}

const toKebabTag = (name: string) => name.replaceAll(/([a-z0-9])([A-Z])/gu, '$1-$2').toLowerCase()

const uiPreset = comarkUi(postComarkPresetOptions)

const authoredComponentTags = new Set<string>([
    ...proseTags,
    'game-mention',
    ...uiPreset.tags,
    ...uiPreset.blocks,
    ...Object.keys(uiPreset.componentInfo),
    ...Object.keys(uiPreset.components).map(toKebabTag),
])
authoredComponentTags.delete('diagram')

const renderedUiComponentTags = new Set<string>(
    Object.keys(uiPreset.components)
        .map(toKebabTag)
        .filter((tag) => !proseTagSet.has(tag)),
)
renderedUiComponentTags.delete('diagram')

const renderedAllowedTags = new Set<string>([
    ...proseTags,
    'game-mention',
    ...uiPreset.tags,
    ...renderedUiComponentTags,
])
renderedAllowedTags.delete('diagram')

const preSecurity = security({
    allowedTags: [...authoredComponentTags],
    allowedProtocols: ['http', 'https', 'mailto'],
    allowDataImages: false,
})

const postSecurity = security({
    allowedTags: [...renderedAllowedTags],
    allowedProtocols: ['http', 'https', 'mailto'],
    allowDataImages: false,
})

function sanitizeComponentNodeAttrs(
    tag: string,
    attrs: ElementNodeAttributes,
): ElementNodeAttributes {
    const cleaned: ElementNodeAttributes = {}
    for (const [name, value] of Object.entries(attrs)) {
        const lower = name.toLowerCase()
        if (/^(on|@|v-on:)|srcdoc|innerhtml/iu.test(lower)) continue

        if (forbiddenDynamicAttrs.has(lower)) continue

        if (lower === 'to' && !['card', 'chip', 'cite', 'ref'].includes(tag)) continue

        if ((lower === 'to' || lower === 'href') && !isSafeComponentDestination(value)) continue

        if (lower === 'src' && typeof value === 'string' && !isSafeComponentDestination(value))
            continue

        if (lower === 'copy' && tag !== 'data-table' && tag !== 'table') continue

        cleaned[name] = value
    }
    return cleaned
}

function sanitizePostTreeNodes(nodes: Array<Node>, phase: 'authored' | 'rendered') {
    for (const node of nodes) {
        if (typeof node === 'string' || node[0] === null) continue

        if (node[0] === 'game-mention') {
            normalizeGameMentionNode(node)
            continue
        }
        const [tag, attrs, ...children] = node
        const lowerTag = tag.toLowerCase()
        const isProse =
            proseTagSet.has(lowerTag) &&
            (phase === 'authored' || !renderedUiComponentTags.has(lowerTag))
        node[1] = isProse
            ? sanitizeProseNodeAttrs(lowerTag, attrs)
            : sanitizeComponentNodeAttrs(lowerTag, attrs)
        sanitizePostTreeNodes(children, phase)
    }
}

const preSanitizePlugin: ComarkPlugin = {
    name: 'liry24-post-pre-sanitize',
    markdownItPlugins: [gameMentionRule],
    async post(state) {
        await preSecurity.post?.(state)
        sanitizePostTreeNodes(state.tree.nodes, 'authored')
    },
}

const postSanitizePlugin: ComarkPlugin = {
    name: 'liry24-post-post-sanitize',
    async post(state) {
        await postSecurity.post?.(state)
        sanitizePostTreeNodes(state.tree.nodes, 'rendered')
    },
}

export const postMarkdownPlugins: Array<ComarkPlugin> = [
    preSanitizePlugin,
    ...uiPreset.plugins,
    postSanitizePlugin,
]

export const postComarkComponentInfo: Record<string, ComponentInfo> =
    componentInfo(postComarkPresetOptions)
