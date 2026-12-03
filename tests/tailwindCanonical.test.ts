import { beforeAll, describe, expect, test } from 'vitest'

import {
    applyCanonicalFixes,
    checkContentForCanonicalClasses,
    loadTailwindDesignSystem,
} from '../scripts/check-tailwind-canonical.ts'
import type { DesignSystemLike } from '../scripts/check-tailwind-canonical.ts'

describe('Tailwind canonical class checker', () => {
    let designSystem: DesignSystemLike

    beforeAll(async () => {
        designSystem = await loadTailwindDesignSystem()
    }, 15_000)

    test.each([
        ['aspect-[3/4]', 'aspect-3/4'],
        ['bg-gradient-to-b', 'bg-linear-to-b'],
        ['lg:max-w-[46rem]', 'lg:max-w-184'],
        ['aspect-[4/5]', 'aspect-4/5'],
        ['max-h-[30rem]', 'max-h-120'],
        ['sm:aspect-[16/10]', 'sm:aspect-16/10'],
        ['sm:max-h-[28rem]', 'sm:max-h-112'],
        ['bg-gradient-to-t', 'bg-linear-to-t'],
        [
            'group-has-[[data-home-showcase]]/layout:mx-0',
            'group-has-data-home-showcase/layout:mx-0',
        ],
        ['break-words', 'wrap-break-word'],
    ])(
        'detects commit a77bab4 non-canonical class %s -> %s',
        (nonCanonical, canonical) => {
            const source = `<template><div class="flex ${nonCanonical} text-sm" /></template>\n`
            const issues = checkContentForCanonicalClasses(source, 'Sample.vue', designSystem)
            expect(issues).toHaveLength(1)
            expect(issues[0]).toMatchObject({
                original: nonCanonical,
                canonical,
                line: 1,
            })
            expect(applyCanonicalFixes(source, issues)).toBe(
                `<template><div class="flex ${canonical} text-sm" /></template>\n`,
            )
        },
        15_000,
    )

    test('detects non-canonical classes across Vue :class, :ui, script cn(), TS ui/class objects, and CSS @apply', () => {
        const vueSource = [
            '<script setup lang="ts">',
            "const dynamic = cn('flex', cond ? 'bg-gradient-to-t' : 'break-words')",
            '</script>',
            '<template>',
            '    <UModal',
            "        :class=\"[{ 'aspect-[4/5]': active }, active ? 'max-h-[30rem]' : `p-4 max-w-${size}`]\"",
            '        :ui="{ content: \'lg:max-w-[46rem]\' }"',
            '    />',
            '</template>',
            '<style scoped>',
            '.box { @apply bg-gradient-to-b; }',
            '</style>',
        ].join('\n')

        const vueIssues = checkContentForCanonicalClasses(vueSource, 'Test.vue', designSystem)
        expect(vueIssues.map((issue) => [issue.original, issue.canonical])).toEqual([
            ['aspect-[4/5]', 'aspect-4/5'],
            ['max-h-[30rem]', 'max-h-120'],
            ['lg:max-w-[46rem]', 'lg:max-w-184'],
            ['bg-gradient-to-t', 'bg-linear-to-t'],
            ['break-words', 'wrap-break-word'],
            ['bg-gradient-to-b', 'bg-linear-to-b'],
        ])

        const fixedVue = applyCanonicalFixes(vueSource, vueIssues)
        expect(checkContentForCanonicalClasses(fixedVue, 'Test.vue', designSystem)).toEqual([])
        expect(fixedVue).toContain('`p-4 max-w-${size}`')

        const tsSource = [
            'export default defineAppConfig({',
            '    ui: {',
            '        alert: {',
            '            compoundVariants: [{ color: "error", class: { title: "break-words" } }],',
            '        },',
            '        card: { base: "aspect-[3/4]" },',
            '    },',
            '})',
            'const item = { class: "sm:max-h-[28rem]" }',
        ].join('\n')

        const tsIssues = checkContentForCanonicalClasses(tsSource, 'app.config.ts', designSystem)
        expect(tsIssues.map((issue) => [issue.original, issue.canonical])).toEqual([
            ['break-words', 'wrap-break-word'],
            ['aspect-[3/4]', 'aspect-3/4'],
            ['sm:max-h-[28rem]', 'sm:max-h-112'],
        ])
    })

    test('ignores comments, plain HTML text, non-class TS strings, and partial interpolations', () => {
        const vueSource = [
            '<script setup lang="ts">',
            '// break-words bg-gradient-to-t',
            "const label = 'break-words aspect-[4/5]'",
            'const prefix = cn(`max-w-${size} bg-gradient-${dir}`)',
            '</script>',
            '<template>',
            '    <!-- break-words aspect-[3/4] -->',
            '    <p title="break-words">break-words lg:max-w-[46rem]</p>',
            '</template>',
            '<style>',
            '/* @apply break-words; */',
            '</style>',
        ].join('\n')

        expect(checkContentForCanonicalClasses(vueSource, 'Ignored.vue', designSystem)).toEqual([])

        const cssSource = '/* @apply bg-gradient-to-t; */\n.a { @apply scroll-smooth; }\n'
        expect(checkContentForCanonicalClasses(cssSource, 'main.css', designSystem)).toEqual([])
    })
})
