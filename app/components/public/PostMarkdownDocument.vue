<script lang="ts">
import type { NodeTransform } from 'comark'
import { components as comarkUiComponents } from 'comark-ui/vue/lazy'

import 'comark-ui/style.css'

import GameMention from './GameMention.global.vue'

// @comark/vue resolves the `components` prop before Nuxt UI's global Prose components,
// so comark-ui's heading (comark-links) and code block (comark-code) renderers would
// replace ProseH1-H4 and ProsePre. Leave plain Markdown to Nuxt UI.
const nuxtUiProseComponents = new Set(['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'Pre'])

const postMarkdownComponents = {
    ...Object.fromEntries(
        Object.entries(comarkUiComponents).filter(([name]) => !nuxtUiProseComponents.has(name)),
    ),
    GameMention,
    'game-mention': GameMention,
}

// comark-links marks anchored headings with `{ icon, label }`; Nuxt UI's Prose headings
// take a boolean and draw their own anchor link.
const transformNode: NodeTransform = ({ tag, props }) => {
    if (/^h[1-6]$/u.test(tag) && typeof props.anchor === 'object' && props.anchor !== null)
        return { props: { ...props, anchor: true } }
}
</script>

<script setup lang="ts">
defineProps<{
    value: PostRenderedDocument
}>()
</script>

<template>
    <MarkdownDocument
        :value="value"
        :components="postMarkdownComponents"
        :transform-node="transformNode"
    />
</template>
