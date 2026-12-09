import type { Node } from 'comark'
import { expect, test } from 'vitest'

import {
    expandGameMentionsInMarkdown,
    gameTitleParts,
    postGameSlugs,
} from '../shared/utils/gameMentions'
import { normalizeGameMentionNode } from '../shared/utils/postMarkdown'

test('post game references preserve exact slugs and skip code, escapes, and links', async () => {
    const source =
        'Before :game[valorant] and <game:exact--igdb-slug>\n\n`:game[inline-code]`\n\n```html\n<game:block-code>\n```\n\n\\:game[escaped] [:game[linked]](https://example.invalid) <game:bad_slug>'
    expect(await postGameSlugs('Title :game[valorant]', source)).toEqual([
        'valorant',
        'exact--igdb-slug',
    ])
})
test('titles support only literal text and mentions; code and escaped tokens remain literal', () => {
    const title = '**Literal** :game[valorant] `<game:code>` \\<game:escaped>'
    const parts = gameTitleParts(title)
    expect(parts.filter((part) => part.slug)).toEqual([
        { text: ':game[valorant]', slug: 'valorant' },
    ])
    expect(parts.map((part) => part.text).join('')).toBe(title)
})

test('titles use matching backtick runs and consume unmatched opening runs together', async () => {
    for (const title of [
        '`` no close `<game:code>` <game:outside>',
        '``literal ` <game:code>`` <game:outside>',
        '`<game:code>`` still code ` <game:outside>',
    ]) {
        expect(gameTitleParts(title).flatMap((part) => (part.slug ? [part.slug] : []))).toEqual([
            'outside',
        ])
        expect(await postGameSlugs('', title)).toEqual(['outside'])
        expect(
            gameTitleParts(title)
                .map((part) => part.text)
                .join(''),
        ).toBe(title)
    }
})

test('expandGameMentionsInMarkdown follows CommonMark closing fence rules', () => {
    const names = new Map([['valorant', 'Valorant']])
    const markdown = ['````md', '```ts', ':game[valorant]', '````', 'Outside :game[valorant]'].join(
        '\n',
    )
    expect(expandGameMentionsInMarkdown(markdown, names)).toBe(
        ['````md', '```ts', ':game[valorant]', '````', 'Outside Valorant'].join('\n'),
    )
})

test('normalizeGameMentionNode downgrades invalid slugs to plain span', () => {
    const node: Node = ['GAME-MENTION', { slug: '../bad' }, 'child']
    normalizeGameMentionNode(node)
    expect(node).toEqual(['span', {}, '../bad'])
})
