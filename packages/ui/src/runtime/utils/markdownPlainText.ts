import { GFM, parser } from '@lezer/markdown'

export const markdownParser = parser.configure(GFM)

const plainTextSkipNodes = new Set([
    'HeaderMark',
    'EmphasisMark',
    'QuoteMark',
    'ListMark',
    'LinkMark',
    'CodeMark',
    'TaskMarker',
    'HorizontalRule',
    'LinkTitle',
    'LinkLabel',
    'LinkReference',
    'CodeInfo',
    'Comment',
    'CommentBlock',
    'HTMLTag',
    'HTMLBlock',
    'StrikethroughMark',
    'TableDelimiter',
    'SubscriptMark',
    'SuperscriptMark',
])

export const markdownPlainText = (source: string): string => {
    if (!source) return ''

    const skipped: Array<[number, number]> = []
    let autolinkDepth = 0
    markdownParser.parse(source).iterate({
        enter({ name, from, to }) {
            if (name === 'Autolink') {
                autolinkDepth += 1
                return
            }
            if (name === 'Escape' && to > from) {
                skipped.push([from, from + 1])
                return
            }
            if (plainTextSkipNodes.has(name) || (name === 'URL' && autolinkDepth === 0)) {
                if (to > from) skipped.push([from, to])
                return false
            }
        },
        leave({ name }) {
            if (name === 'Autolink') autolinkDepth = Math.max(0, autolinkDepth - 1)
        },
    })

    if (!skipped.length) return source.replaceAll(/\s+/g, ' ').trim()

    skipped.sort((a, b) => a[0] - b[0] || a[1] - b[1])
    let output = ''
    let cursor = 0
    for (const [from, to] of skipped) {
        if (from > cursor) output += source.slice(cursor, from)
        if (to > cursor) cursor = to
    }
    if (cursor < source.length) output += source.slice(cursor)

    return output.replaceAll(/\s+/g, ' ').trim()
}
