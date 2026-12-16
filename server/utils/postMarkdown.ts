import type { ComarkPlugin, ElementNodeAttributes } from 'comark'
import type { ComponentInfo, PresetOptions } from 'comark-ui'
import { componentInfo } from 'comark-ui'
import comarkUi from 'comark-ui/vue'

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
    calendar: false,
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

        if (
            (lower === 'to' || lower === 'href' || lower === 'src') &&
            !isSafeComponentDestination(value)
        )
            continue

        if (lower === 'copy' && tag !== 'data-table') continue

        cleaned[name] = value
    }
    return cleaned
}

function sanitizeAttrsForPhase(phase: 'authored' | 'rendered') {
    return (lowerTag: string, attrs: ElementNodeAttributes): ElementNodeAttributes => {
        const isProse =
            proseTagSet.has(lowerTag) &&
            (phase === 'authored' || !renderedUiComponentTags.has(lowerTag))
        return isProse
            ? sanitizeProseNodeAttrs(lowerTag, attrs)
            : sanitizeComponentNodeAttrs(lowerTag, attrs)
    }
}

const preSanitizePlugin: ComarkPlugin = createPostSanitizePlugin({
    name: 'liry24-post-pre-sanitize',
    allowedTags: [...authoredComponentTags],
    markdownItPlugins: [gameMentionRule],
    sanitizeAttrs: sanitizeAttrsForPhase('authored'),
})

const postSanitizePlugin: ComarkPlugin = createPostSanitizePlugin({
    name: 'liry24-post-post-sanitize',
    allowedTags: [...renderedAllowedTags],
    sanitizeAttrs: sanitizeAttrsForPhase('rendered'),
})

export const postMarkdownPlugins: Array<ComarkPlugin> = [
    preSanitizePlugin,
    ...uiPreset.plugins,
    postSanitizePlugin,
]

export const postComarkComponentInfo: Record<string, ComponentInfo> =
    componentInfo(postComarkPresetOptions)
