import { render } from '@nuxt/test-utils/browser'
import { expect, test } from 'vitest'
import { defineComponent, h } from 'vue'

import PostMarkdownDocument from '../../app/components/public/PostMarkdownDocument.vue'

test('renders headings and code blocks with Nuxt UI prose instead of comark-ui overrides', async () => {
    const value: PostRenderedDocument = {
        nodes: [
            [
                'h2',
                { id: 'setup', anchor: { icon: '#', label: 'Section titled "Setup"' } },
                'Setup',
            ],
            [
                'pre',
                { language: 'ts', filename: 'example.ts' },
                ['code', { class: 'language-ts' }, 'const retained = true'],
            ],
        ],
        frontmatter: {},
        meta: {},
    }
    const screen = await render(
        defineComponent({ setup: () => () => h(PostMarkdownDocument, { value }) }),
        { route: false },
    )

    const heading = screen.getByRole('heading', { level: 2, name: 'Setup' })
    await expect.element(heading).toHaveClass('font-bold')
    await expect
        .element(heading.getByRole('link', { name: 'Setup' }))
        .toHaveAttribute('href', '#setup')
    await expect.element(screen.getByText('example.ts')).toBeVisible()
    await expect
        .element(screen.getByRole('button', { name: 'Copy code to clipboard' }))
        .toBeInTheDocument()
    expect(screen.container.querySelector('.cl-heading, .ck')).toBeNull()
})
