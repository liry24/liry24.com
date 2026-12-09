<script lang="ts">
const alphabet = 'abcdefghijklmnopqrstuvwxyz'
const getRandomLetter = () => alphabet[Math.floor(Math.random() * alphabet.length)] || ''
</script>

<script setup lang="ts">
import { Primitive } from 'reka-ui'
import type { HTMLAttributes } from 'vue'

interface Props {
    text: string
    duration?: number
    as?: string
    class?: HTMLAttributes['class']
}
const { text, duration = 600, as = 'span', class: className = undefined } = defineProps<Props>()

const reducedMotion = usePreferredReducedMotion()
const displayText = ref(text.split(''))
let startTime: number | null = null

const { pause, resume } = useRafFn(
    ({ timestamp }) => {
        if (startTime === null) startTime = timestamp
        const elapsed = timestamp - startTime
        const progress = duration > 0 ? elapsed / duration : 1

        if (progress >= 1 || text.length === 0) {
            displayText.value = text.split('')
            pause()
            return
        }

        const revealed = progress * text.length
        displayText.value = displayText.value.map((letter, i) =>
            letter === ' ' ? letter : i <= revealed ? (text[i] ?? '') : getRandomLetter(),
        )
    },
    { immediate: false },
)

watch(
    () => text,
    (newText) => {
        displayText.value = newText.split('')
        startTime = null
        pause()
        if (reducedMotion.value !== 'reduce') resume()
    },
)
</script>

<template>
    <Primitive :as="as" :class="cn('flex', className)">
        <span class="sr-only">{{ text }}</span>
        <span
            v-for="(letter, i) in displayText"
            :key="i"
            aria-hidden="true"
            :class="cn('inline-block', letter === ' ' ? 'w-2 sm:w-3' : '')"
        >
            {{ letter }}
        </span>
    </Primitive>
</template>
