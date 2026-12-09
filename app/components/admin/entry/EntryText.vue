<script setup lang="ts">
const model = defineModel<string | undefined>()
defineProps<{
    label: string
    name: string
    error?: string
    required?: boolean
    description?: string
    placeholder?: string
    type?: 'text' | 'url'
    rows?: number
}>()
</script>

<template>
    <UFormField :label="label" :error="error" :required="required" :description="description">
        <UTextarea
            v-if="rows !== undefined"
            v-model="model"
            :name="name"
            :required="required"
            :placeholder="placeholder"
            :rows="rows"
            class="w-full"
        />
        <UInput
            v-else
            :name="name"
            :model-value="model ?? ''"
            :required="required"
            :placeholder="placeholder"
            :type="type ?? 'text'"
            class="w-full"
            @update:model-value="model = $event"
        />
    </UFormField>
</template>
