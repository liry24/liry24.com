<script setup lang="ts">
import type { ContentSchedule } from 'vite-hub/content'

const open = defineModel<boolean>('open', { required: true })
const {
    schedules = [],
    busy = false,
    saving = false,
    finalFocus,
} = defineProps<{
    schedules?: Array<ContentSchedule>
    busy?: boolean
    saving?: boolean
    finalFocus?: () => HTMLElement | null
}>()
const emit = defineEmits<{
    schedule: [at: string]
    unschedule: [scheduleId: string]
}>()

const localInput = ref('')
const validationError = ref('')

watch(
    () => [open.value, schedules.length] as const,
    ([isOpen, count], previous) => {
        if (!isOpen) return
        if (!previous?.[0] || (count === 0 && previous[1] > 0)) {
            validationError.value = ''
            localInput.value = defaultScheduleLocalInput()
        }
    },
)

const handleSubmit = () => {
    if (schedules.length > 0) return

    validationError.value = ''
    const at = toIsoFromLocalInput(localInput.value)
    if (!at || Date.parse(at) <= Date.now()) {
        validationError.value = 'Choose a future date and time.'
        return
    }
    emit('schedule', at)
}
</script>

<template>
    <UiFormDialog
        v-model:open="open"
        title="Scheduled publish"
        submit-label="Schedule"
        submitting-label="Scheduling…"
        :busy="busy"
        :saving="saving"
        :hide-submit="schedules.length > 0"
        :final-focus="finalFocus"
        @submit="handleSubmit"
    >
        <div class="grid gap-4">
            <UFormField
                v-if="!schedules.length"
                label="Schedule at"
                description="Use your local time."
                :error="validationError || undefined"
                required
            >
                <UInput
                    v-model="localInput"
                    type="datetime-local"
                    :disabled="busy"
                    required
                    class="w-full"
                />
            </UFormField>
            <ul v-if="schedules.length" class="border-default divide-default divide-y border-t">
                <li
                    v-for="entry in schedules"
                    :key="entry.id"
                    class="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                >
                    <span>
                        <NuxtTime :datetime="entry.at" date-style="medium" time-style="short" />
                        · {{ entry.status }}
                    </span>
                    <UButton
                        type="button"
                        variant="ghost"
                        color="error"
                        :disabled="busy"
                        @click="emit('unschedule', entry.id)"
                    >
                        Cancel schedule
                    </UButton>
                </li>
            </ul>
        </div>
    </UiFormDialog>
</template>
