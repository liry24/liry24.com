<script setup lang="ts">
import { useId, useTemplateRef } from 'vue'
import type { VNode } from 'vue'

import { UButton, UModal } from '#components'

import type { DialogFinalFocus } from '../types'

const open = defineModel<boolean>('open', { required: true })

const {
    title,
    description,
    busy = false,
    saving = false,
    wide = false,
    finalFocus,
    submitLabel = 'Save',
    submittingLabel = 'Saving…',
    cancelLabel = 'Cancel',
    hideSubmit = false,
} = defineProps<{
    title: string
    description?: string
    busy?: boolean
    saving?: boolean
    wide?: boolean
    finalFocus?: DialogFinalFocus
    submitLabel?: string
    submittingLabel?: string
    cancelLabel?: string
    hideSubmit?: boolean
}>()

const emit = defineEmits<{ submit: [] }>()
defineSlots<{
    default?: () => Array<VNode>
    overlays?: () => Array<VNode>
}>()

const formId = useId()
const form = useTemplateRef<HTMLFormElement>('form')

function handleOpenAutoFocus(event: Event) {
    const first = form.value?.querySelector<HTMLElement>(
        'input:not([type="hidden"]):not(:disabled), select:not(:disabled), textarea:not(:disabled)',
    )
    if (first) {
        event.preventDefault()
        first.focus()
    }
}

function handleCloseAutoFocus(event: Event) {
    const target = typeof finalFocus === 'function' ? finalFocus() : null
    if (target) {
        event.preventDefault()
        target.focus()
    }
}
</script>

<template>
    <UModal
        v-model:open="open"
        :title="title"
        :description="description"
        :dismissible="!busy"
        :close="!busy"
        :ui="{
            content: wide ? 'sm:max-w-4xl' : 'sm:max-w-xl',
            footer: 'justify-end',
        }"
        :content="{
            onInteractOutside: (event) => event.preventDefault(),
            onOpenAutoFocus: handleOpenAutoFocus,
            onCloseAutoFocus: handleCloseAutoFocus,
        }"
    >
        <template #body>
            <form :id="formId" ref="form" @submit.prevent="emit('submit')">
                <slot />
            </form>
        </template>
        <template #footer="{ close }">
            <UButton
                type="button"
                variant="ghost"
                color="neutral"
                :disabled="busy"
                @click="close()"
            >
                {{ cancelLabel }}
            </UButton>
            <UButton
                v-if="!hideSubmit"
                type="submit"
                :form="formId"
                color="primary"
                :disabled="busy"
                :loading="saving"
            >
                {{ saving ? submittingLabel : submitLabel }}
            </UButton>
        </template>
    </UModal>
    <slot name="overlays" />
</template>
