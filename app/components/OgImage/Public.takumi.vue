<script setup lang="ts">
interface Props {
    title?: string
}
const { title = 'title' } = defineProps<Props>()
</script>

<template>
    <div
        class="flex size-full flex-col justify-between gap-16 bg-black px-24 py-20"
        style="font-family: 'Instrument Serif'"
    >
        <h1
            class="mr-auto text-[9rem] leading-none tracking-tight text-white [text-box:trim-both_cap_alphabetic]"
        >
            {{ title }}
        </h1>

        <h2
            class="ml-auto text-[4rem] leading-none text-[#bbbbbb] [text-box:trim-both_cap_alphabetic]"
        >
            Liry24
        </h2>
    </div>
</template>
