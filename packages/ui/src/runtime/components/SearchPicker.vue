<script setup lang="ts">
import { useAsyncOptions } from '@ui-sdk/vue/async-options'
import {
    Combobox,
    ComboboxContent,
    ComboboxInput,
    ComboboxItem,
    ComboboxList,
} from '@ui-sdk/vue/combobox'
import { computed, ref, shallowRef, useId, watch } from 'vue'
import type { VNode } from 'vue'

import { UButton, UIcon, UModal } from '#components'

import { useUiIcons } from '../composables/icons'
import type { DialogFinalFocus } from '../types'

const open = defineModel<boolean>('open', { required: true })
const { title, label, load, finalFocus, placeholder, minQueryText, emptyText } = defineProps<{
    title: string
    label: string
    load: (
        query: string,
        signal: AbortSignal,
        update?: (items: Array<string>) => void,
    ) => Promise<Array<string>>
    finalFocus?: DialogFinalFocus
    placeholder?: string
    minQueryText?: string
    emptyText?: string
}>()
const emit = defineEmits<{ select: [value: string] }>()
defineSlots<{
    item?: (props: { value: string }) => Array<VNode>
}>()

const inputId = useId()
const icons = useUiIcons()
const inputQuery = ref('')
const toItems = (values: Array<string>) => values.map((value) => ({ value, label: value }))
const partialItems = shallowRef<ReturnType<typeof toItems>>([])
const { state, setQuery, reload } = useAsyncOptions(
    async (query, { signal }): Promise<ReturnType<typeof toItems>> => {
        partialItems.value = []
        const items = await load(query, signal, (next) => {
            if (
                open.value &&
                !signal.aborted &&
                state.value.query === query &&
                state.value.status === 'loading'
            )
                partialItems.value = toItems(next)
        })
        return toItems(items)
    },
    { debounce: 280, minLength: 2 },
)
const visibleItems = computed(() => {
    if (inputQuery.value.trim() !== state.value.query.trim()) return []
    if (state.value.status === 'loading') return partialItems.value
    return state.value.status === 'idle' ? state.value.items : []
})

watch(
    open,
    (value) => {
        if (!value) {
            inputQuery.value = ''
            partialItems.value = []
            setQuery('')
        }
    },
    { flush: 'sync' },
)

function handleOpenAutoFocus(event: Event) {
    const input = document.getElementById(inputId)
    if (input) {
        event.preventDefault()
        input.focus()
    }
}

function handleCloseAutoFocus(event: Event) {
    const target = typeof finalFocus === 'function' ? finalFocus() : null
    if (target) {
        event.preventDefault()
        target.focus()
    }
}

function search(query: string, details?: { composing?: boolean }) {
    inputQuery.value = query
    if (!open.value || details?.composing) return
    if (query !== state.value.query) partialItems.value = []
    setQuery(query, details)
}

function select(value: unknown) {
    if (typeof value !== 'string' || !value) return
    emit('select', value)
    open.value = false
}
</script>

<template>
    <UModal
        v-model:open="open"
        :title="title"
        :ui="{
            content: 'sm:max-w-lg overflow-visible',
            body: 'overflow-visible',
        }"
        :content="{
            onOpenAutoFocus: handleOpenAutoFocus,
            onCloseAutoFocus: handleCloseAutoFocus,
        }"
    >
        <template #body>
            <div class="ui-search-picker-body">
                <Combobox
                    :items="visibleItems"
                    :query="inputQuery"
                    :status="state.status"
                    :filter="false"
                    :auto-highlight="true"
                    @query-change="search"
                    @value-change="select"
                >
                    <div class="ui-search-picker-field">
                        <UIcon
                            :name="icons.search"
                            class="ui-icon ui-search-picker-icon"
                            aria-hidden="true"
                        />
                        <ComboboxInput
                            :id="inputId"
                            class="ui-input ui-search-picker-input"
                            type="search"
                            :aria-label="label"
                            :placeholder="placeholder ?? 'Search'"
                        />
                    </div>
                    <ComboboxContent class="ui-search-picker-results">
                        <ComboboxList class="ui-search-picker-list">
                            <ComboboxItem
                                v-for="item in visibleItems"
                                :key="item.value"
                                :value="item.value"
                                :label="item.label"
                                class="ui-search-picker-item"
                            >
                                <slot name="item" :value="item.value">{{ item.label }}</slot>
                            </ComboboxItem>
                        </ComboboxList>
                    </ComboboxContent>
                </Combobox>
                <p v-if="state.status === 'loading'" role="status" class="text-muted text-xs">
                    Searching…
                </p>
                <div v-else-if="state.status === 'error'" class="ui-search-picker-status">
                    <p role="alert" class="text-error text-xs">Could not load search results.</p>
                    <UButton size="xs" variant="outline" color="neutral" @click="reload()">
                        Retry
                    </UButton>
                </div>
                <p v-else-if="state.query.trim().length < 2" class="text-muted text-xs">
                    {{ minQueryText ?? 'Enter at least two characters.' }}
                </p>
                <p v-else-if="!state.items.length" role="status" class="text-muted text-xs">
                    {{ emptyText ?? 'No results found.' }}
                </p>
            </div>
        </template>
    </UModal>
</template>
