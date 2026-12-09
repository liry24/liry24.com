<script setup lang="ts">
const model = defineModel<string | undefined>()
defineProps<{ error?: string; required?: boolean }>()
defineEmits<{ search: [event: MouseEvent] }>()
</script>

<template>
    <UFormField label="Icon" :error="error" :required="required">
        <div class="flex flex-wrap items-center gap-2">
            <Icon v-if="model" :name="model" class="shrink-0 text-lg" aria-hidden="true" />
            <UInput
                :model-value="model ?? ''"
                name="data.icon"
                :required="required"
                placeholder="lucide:link"
                class="min-w-28 flex-1 font-mono"
                @update:model-value="model = $event"
            />
            <UButton
                type="button"
                variant="outline"
                color="neutral"
                icon="mingcute:search-line"
                class="shrink-0"
                @click="$emit('search', $event)"
            >
                Find icon
            </UButton>
        </div>
    </UFormField>
</template>
