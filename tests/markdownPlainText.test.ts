import type { TriggerMenuSelectDetails } from '@ui-sdk/vue/trigger-menu'
import { expect, test } from 'vitest'

import {
    applyMarkdownSlashCommand,
    markdownPlainText,
} from '../packages/ui/src/runtime/utils/markdown'

type SlashDetails = Pick<TriggerMenuSelectDetails, 'trigger' | 'arguments' | 'insert'>

const makeDetails = (trigger: string, args: Record<string, string> = {}) => {
    const inserted: Array<string> = []
    const details: SlashDetails = {
        trigger,
        arguments: args,
        insert: (content) => {
            if (typeof content === 'string') inserted.push(content)
        },
    }
    return { details, inserted }
}

test('markdownPlainText strips Markdown syntax while preserving readable text', () => {
    expect(markdownPlainText('')).toBe('')
    expect(
        markdownPlainText(
            '# Title\n\nA **bold** and _italic_ line with `code` and a [link](https://example.com).',
        ),
    ).toBe('Title A bold and italic line with code and a link.')
    expect(markdownPlainText('- First item\n- [x] Second task\n\n> Quoted note')).toBe(
        'First item Second task Quoted note',
    )
    expect(
        markdownPlainText('See ![alt text](https://example.com/a.png) and <https://liry24.com>.'),
    ).toBe('See alt text and https://liry24.com.')
    expect(markdownPlainText(String.raw`Escaped \*stars\*<!-- hidden -->`)).toBe('Escaped *stars*')
})

test('markdownPlainText strips GFM strikethrough, table delimiters, HTML blocks, and link references', () => {
    expect(markdownPlainText('Keep ~~removed~~ text.')).toBe('Keep removed text.')
    expect(markdownPlainText('| Col A | Col B |\n| --- | --- |\n| 1 | 2 |')).toBe('Col A Col B 1 2')
    expect(markdownPlainText('Intro\n\n<div>hidden block</div>\n\nOutro')).toBe('Intro Outro')
    expect(markdownPlainText('[Guide][ref]\n\n[ref]: https://example.com "Title"')).toBe('Guide')
})

test('applyMarkdownSlashCommand validates heading levels and sanitizes links', () => {
    for (const invalid of ['0', '7', '-1', 'abc', '']) {
        const { details, inserted } = makeDetails('/', { level: invalid })
        expect(applyMarkdownSlashCommand('heading', details, '')).toBe(false)
        expect(inserted).toEqual([])
    }

    const validHeading = makeDetails('/heading ')
    expect(applyMarkdownSlashCommand('2', validHeading.details, 'Prev line')).toBe(true)
    expect(validHeading.inserted).toEqual(['\n\n## '])

    const emptyLink = makeDetails('/', { url: '   ' })
    expect(applyMarkdownSlashCommand('link', emptyLink.details, '')).toBe(false)
    expect(emptyLink.inserted).toEqual([])

    const escapedLink = makeDetails('/', {
        url: 'https://example.com/a\\',
        label: '[Docs]',
    })
    expect(applyMarkdownSlashCommand('link', escapedLink.details, '')).toBe(true)
    expect(escapedLink.inserted).toEqual([String.raw`[\[Docs\]](<https://example.com/a%5C>)`])
})
