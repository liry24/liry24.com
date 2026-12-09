<script setup lang="ts">
const {
    locked,
    holderName,
    takingOver = false,
    subject,
} = defineProps<{
    locked: boolean
    holderName?: string | null
    takingOver?: boolean
    subject?: string
}>()
const emit = defineEmits<{ takeover: [] }>()

const title = computed(() => {
    const holder = holderName || 'Another editor session'
    return subject
        ? `${holder} currently holds the edit lock ${subject}.`
        : `${holder} currently holds the edit lock.`
})
</script>

<template>
    <UAlert v-if="locked" role="alert" color="error" variant="subtle" :title="title">
        <template #actions>
            <UButton
                label="Take over editing"
                size="xs"
                variant="outline"
                color="neutral"
                :loading="takingOver"
                @click="emit('takeover')"
            />
        </template>
    </UAlert>
</template>
