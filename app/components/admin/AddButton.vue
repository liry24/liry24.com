<script setup lang="ts">
const { disabled = false, shortcut = 'n' } = defineProps<{
    disabled?: boolean
    shortcut?: string
}>()
const emit = defineEmits<{ click: [event: MouseEvent] }>()

const button = useTemplateRef<{ $el?: HTMLElement }>('button')
defineExpose({
    focus: () => button.value?.$el?.focus(),
    get el() {
        return button.value?.$el ?? null
    },
})
</script>

<template>
    <UButton
        ref="button"
        type="button"
        icon="mingcute:add-line"
        color="primary"
        :aria-keyshortcuts="!disabled ? shortcut.toUpperCase() : undefined"
        :disabled="disabled"
        @click="emit('click', $event)"
    >
        Add
        <UKbd v-if="!disabled" :value="shortcut" size="sm" variant="subtle" aria-hidden="true" />
    </UButton>
</template>
