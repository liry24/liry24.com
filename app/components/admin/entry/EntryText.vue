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
}>()
</script>

<template>
    <UFormField :label="label" :error="error" :required="required" :description="description">
        <UInput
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
