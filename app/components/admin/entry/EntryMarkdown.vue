<script setup lang="ts">
const model = defineModel<string | undefined>()

const {
    label,
    error,
    required,
    disabled,
    description = 'Supports Markdown. Type / to insert formatting.',
    placeholder = 'Write Markdown…',
} = defineProps<{
    label: string
    error?: string
    required?: boolean
    disabled?: boolean
    description?: string
    placeholder?: string
}>()

const showPreview = ref(false)
const source = computed({
    get: () => model.value ?? '',
    set: (value: string) => {
        model.value = value || undefined
    },
})
</script>

<template>
    <UFormField :label="label" :error="error" :required="required" :description="description">
        <UCard
            v-if="showPreview"
            :ui="{ body: 'prose dark:prose-invert min-h-40 max-w-none p-3 sm:p-3' }"
        >
            <Markdown
                v-if="source.trim()"
                :value="source"
                :plugins="[postMarkdownSecurity]"
                class="min-w-0 text-sm leading-relaxed wrap-break-word *:first:mt-0 *:last:mb-0"
            />
            <p v-else class="text-muted text-sm">Nothing to preview.</p>
        </UCard>
        <UiMarkdownEditor
            v-show="!showPreview"
            v-model="source"
            :placeholder="placeholder"
            :disabled="disabled"
            :required="required"
            compact
        />
        <div class="flex justify-end pt-1">
            <UButton
                type="button"
                size="xs"
                variant="ghost"
                color="neutral"
                :disabled="disabled"
                @click="showPreview = !showPreview"
            >
                {{ showPreview ? 'Edit Markdown' : 'Preview Markdown' }}
            </UButton>
        </div>
    </UFormField>
</template>
