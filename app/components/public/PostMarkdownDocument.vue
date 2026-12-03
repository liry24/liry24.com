<script setup lang="ts">
import { components as comarkUiComponents } from 'comark-ui/vue/lazy'

import 'comark-ui/style.css'

import GameMention from './GameMention.global.vue'

defineProps<{
    value: PostRenderedDocument
}>()

const postMarkdownComponents = {
    ...comarkUiComponents,
    GameMention,
    'game-mention': GameMention,
}
</script>

<template>
    <MarkdownDocument :value="value" :components="postMarkdownComponents" />
</template>
