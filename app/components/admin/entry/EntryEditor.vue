<script setup lang="ts">
import { fieldErrors, submitForm } from 'vite-hub/forms/client'

const props = defineProps<{
    model: PortfolioCollectionName
    item?: AdminEntryRecord
    initialData?: AdminEntryData
    catalogItems?: Array<GameCatalogItem>
    catalogMeta?: Record<string, GameCatalogMeta>
    finalFocus: () => HTMLElement | null
}>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ saved: [] }>()
const toast = useToast()
const meta = computed(() => portfolioCollectionMeta[props.model])
const data = ref<AdminEntryData>({})
const saving = ref(false)
const uploading = ref(false)
const busy = computed(() => saving.value || uploading.value)
const errors = ref<Record<string, string>>({})
const fieldset = useTemplateRef<HTMLFieldSetElement>('fieldset')
const stats = useTemplateRef('stats')
const artFields = useTemplateRef('artFields')
const manualSlug = ref(false)
const hasSlug = computed(() => props.model !== 'careers' && props.model !== 'skills')
const slugKey = computed(() => (props.model === 'gameStats' ? 'periodKey' : 'slug'))
const slugLabel = computed(() => (props.model === 'gameStats' ? 'Period key' : 'Slug'))
const iconOpen = ref(false)
const iconTrigger = shallowRef<HTMLElement | null>(null)
const loadIcons = useAdminIconSearch(() => iconOpen.value)
const hasIcon = computed(() => ['works', 'skills', 'socials'].includes(props.model))
const title = computed(() =>
    props.item ? `Edit ${meta.value.entryLabel}` : `New ${meta.value.entryLabel}`,
)
const lease = useAdminContentLease({
    collection: () => props.model,
    id: () => props.item?.id,
    active: open,
})
let hydratingEntry = false

watch(open, (value) => {
    if (value) {
        hydratingEntry = true
        data.value = structuredClone(toRaw(props.item?.data ?? props.initialData ?? {}))
        manualSlug.value = false
        if (props.model === 'works') data.value.style ??= 'small'
        errors.value = {}
        void nextTick().then(() => {
            hydratingEntry = false
        })
    } else iconOpen.value = false
})

watch(
    data,
    () => {
        if (open.value && !hydratingEntry) lease.markInput()
    },
    { deep: true },
)

function openIcon(event: MouseEvent) {
    iconTrigger.value = event.currentTarget as HTMLButtonElement | null
    iconOpen.value = true
}

async function showErrors(message: string, fields: Record<string, string> = {}) {
    errors.value = fields
    toastAdminError(message, 'Could not save draft.')
    await nextTick()
    const invalid = fieldset.value?.querySelector<HTMLElement>('[aria-invalid="true"]')
    if (invalid) {
        const details = invalid.closest('details')
        if (details) details.open = true
        invalid.focus()
    }
}

async function save() {
    if (busy.value) return
    errors.value = {}
    const { order: _order, ...payload } = { ...data.value }
    const key = slugKey.value
    if (hasSlug.value && manualSlug.value) {
        const value = payload[key]?.trim()
        if (!value) {
            await showErrors('Check the highlighted fields.', {
                [`data.${key}`]: `Enter a ${slugLabel.value.toLowerCase()}.`,
            })
            return
        }
        payload[key] = value
    } else delete payload[key]

    if (props.model === 'works' || props.model === 'arts' || props.model === 'gameStats')
        payload.href = payload.href?.trim() || undefined

    let gameConfig:
        | {
              igdbId: number
              primaryMetric?: string
              metrics: GameRecordData['metrics']
          }
        | undefined

    if (props.model === 'gameStats') {
        const result = stats.value?.getSubmission()
        if (!result || Object.keys(result.errors).length) {
            await showErrors('Check the highlighted fields.', result?.errors)
            return
        }
        payload.game = result.game
        payload.values = result.values
        gameConfig = result.gameConfig
    }

    type EntryFormSubmission = {
        id?: string
        leaseSession?: string
        data: AdminEntryData
        gameConfig?: {
            igdbId: number
            primaryMetric?: string
            metrics: GameRecordData['metrics']
        }
    }

    saving.value = true
    let failed: { message: string; fields?: Record<string, string> } | undefined
    try {
        if (props.model === 'arts') {
            await artFields.value?.waitForDepth()
            if (data.value.images) payload.images = data.value.images
        }

        const submission: EntryFormSubmission = { data: payload }
        if (props.item) submission.id = props.item.id
        if (lease.sessionId) submission.leaseSession = lease.sessionId
        if (gameConfig) submission.gameConfig = gameConfig
        const [error] = await submitForm(meta.value.endpoint, submission)
        if (error) {
            const rawFields = fieldErrors(error)
            failed = {
                message: error.message,
                fields:
                    props.model === 'gameStats'
                        ? (stats.value?.mapServerErrors(rawFields) ?? rawFields)
                        : rawFields,
            }
        }
    } catch (error) {
        failed = { message: adminErrorMessage(error, 'Could not save draft.') }
    } finally {
        saving.value = false
    }
    if (failed) {
        await showErrors(failed.message, failed.fields)
        return
    }
    toast.add({ title: 'Saved draft', color: 'success' })
    open.value = false
    emit('saved')
}
</script>

<template>
    <UiFormDialog
        v-model:open="open"
        :title="title"
        submit-label="Save draft"
        :busy="busy"
        :saving="saving"
        :wide="model === 'works' || model === 'arts' || model === 'gameStats'"
        :final-focus="finalFocus"
        @submit="save"
    >
        <UAlert
            v-if="lease.lockedByOther.value"
            role="alert"
            color="error"
            variant="subtle"
            :title="`${lease.holder.value?.user.name || 'Another editor session'} currently holds the edit lock.`"
            class="mb-4"
        >
            <template #actions>
                <UButton
                    label="Take over editing"
                    size="xs"
                    variant="outline"
                    color="neutral"
                    :loading="lease.takingOver.value"
                    @click="lease.takeover()"
                />
            </template>
        </UAlert>
        <fieldset v-if="open" ref="fieldset" :disabled="busy" class="min-w-0">
            <AdminEntryWorkFields
                v-if="model === 'works'"
                v-model="data"
                :errors="errors"
                :busy="busy"
                @busy="uploading = $event"
                @search="openIcon"
            />
            <AdminEntryArtFields
                v-else-if="model === 'arts'"
                ref="artFields"
                v-model="data"
                :errors="errors"
                :busy="busy"
                @busy="uploading = $event"
            />
            <AdminEntryCareerFields
                v-else-if="model === 'careers'"
                v-model="data"
                :errors="errors"
            />
            <AdminEntrySkillFields
                v-else-if="model === 'skills'"
                v-model="data"
                :errors="errors"
                @search="openIcon"
            />
            <AdminEntrySocialFields
                v-else-if="model === 'socials'"
                v-model="data"
                :errors="errors"
                @search="openIcon"
            />
            <AdminEntryGameStatsFields
                v-else
                ref="stats"
                v-model="data"
                :errors="errors"
                :busy="busy"
                :editing-id="item?.id"
                :catalog-items="catalogItems"
                :catalog-meta="catalogMeta"
                @busy="uploading = $event"
                @dirty="lease.markInput()"
            />
            <AdminEntrySlug
                v-if="hasSlug"
                v-model="data[slugKey]"
                v-model:manual="manualSlug"
                :label="slugLabel"
                :name="`data.${slugKey}`"
                :error="errors[`data.${slugKey}`]"
                class="mt-5"
            />
        </fieldset>
        <template #overlays>
            <UiSearchPicker
                v-if="hasIcon"
                v-model:open="iconOpen"
                title="Choose an icon"
                label="Search Iconify icons"
                placeholder="Search by name or keyword"
                empty-text="No icons found."
                :load="loadIcons"
                :final-focus="() => iconTrigger"
                @select="data.icon = $event"
            >
                <template #item="{ value }">
                    <Icon :name="value" class="shrink-0 text-lg" aria-hidden="true" />
                    <span>{{ value }}</span>
                </template>
            </UiSearchPicker>
        </template>
    </UiFormDialog>
</template>
