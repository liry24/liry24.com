<script setup lang="ts">
import { submitForm } from 'vite-hub/forms/client'

const route = useRoute()

const modelParam = String(route.params.model ?? '')
if (!Object.hasOwn(portfolioCollectionMeta, modelParam))
    throw createError({ status: 404, statusText: 'Model not found' })

const model = modelParam as PortfolioCollectionName
const meta = portfolioCollectionMeta[model]
const showInternalId = model !== 'careers' && model !== 'skills'
const showItemIcon = model === 'socials' || model === 'skills'

const { data, pending, error, refresh } = await useFetch(`/api/admin/content/${model}`, {
    key: `admin-model:${model}`,
})

type AdminItem = NonNullable<typeof data.value>['items'][number]

const items = computed(() => data.value?.items ?? [])
const currentOrder = computed(() => items.value.map((item) => item.id))
const editorOpen = ref(false)
const addButton = useTemplateRef<{ $el?: HTMLElement }>('addButton')
const reorderButton = useTemplateRef<{ $el?: HTMLElement }>('reorderButton')
const editTrigger = shallowRef<HTMLElement | null>(null)
const editingEntry = shallowRef<AdminEntryRecord>()

const { busyId, publishDocument, deleteDocument } = useAdminContentActions(model, refresh, 'item')
const { generateAndUploadFromMedia } = useAdminArtDepth()
const toast = useToast()
const bulkGenerating = ref(false)
const bulkProgress = ref<{ current: number; total: number } | null>(null)

const hasPrimaryDepth = (item: AdminItem) =>
    'images' in item.data && Boolean(item.data.images[0]?.depth)

const missingDepthArts = computed(() =>
    model === 'arts'
        ? items.value.filter(
              (item) =>
                  'images' in item.data &&
                  item.data.images.length > 0 &&
                  !item.data.images[0]?.depth,
          )
        : [],
)

const bulkDepthLabel = computed(() =>
    bulkGenerating.value && bulkProgress.value
        ? `Generating ${bulkProgress.value.current}/${bulkProgress.value.total}…`
        : `Generate depth maps (${missingDepthArts.value.length})`,
)

let unmounted = false
onBeforeUnmount(() => {
    unmounted = true
})

const generateMissingDepths = async () => {
    if (model !== 'arts' || bulkGenerating.value || pending.value) return
    const targets = [...missingDepthArts.value]
    if (!targets.length) return

    bulkGenerating.value = true
    let generated = 0
    let failed = 0
    try {
        for (const [index, item] of targets.entries()) {
            if (unmounted) break
            bulkProgress.value = { current: index + 1, total: targets.length }
            if (!('images' in item.data)) continue
            const primary = item.data.images[0]
            if (!primary || primary.depth) continue

            const depth = await generateAndUploadFromMedia(primary)
            if (unmounted) break
            if (!depth) {
                failed++
                continue
            }

            const updatedImages: Array<ArtImageReference> = [
                { ...primary, depth },
                ...item.data.images.slice(1),
            ]
            let savedResponse: Response | undefined
            const [formError] = await submitForm(
                'art',
                {
                    id: item.id,
                    data: { ...item.data, images: updatedImages },
                },
                {
                    fetch: async (input, init) => {
                        const response = await fetch(input, init)
                        if (response.ok) savedResponse = response.clone()
                        return response
                    },
                },
            )
            if (unmounted) break
            if (formError) {
                failed++
                continue
            }

            if (item.status?.state === 'published') {
                const body = (await savedResponse?.json().catch(() => undefined)) as
                    | { digest?: unknown }
                    | undefined
                const digest = typeof body?.digest === 'string' ? body.digest : undefined
                try {
                    await $fetch('/api/admin/content/publish', {
                        method: 'POST',
                        body: digest
                            ? { action: 'publish', collection: 'arts', id: item.id, digest }
                            : { action: 'publish', collection: 'arts', id: item.id },
                    })
                } catch {
                    failed++
                    continue
                }
            }
            generated++
        }
        if (unmounted) return

        await refresh()
        if (generated > 0) {
            toast.add({
                title: `Generated ${generated} depth map${generated === 1 ? '' : 's'}`,
                color: failed ? 'warning' : 'success',
            })
        } else if (failed > 0) {
            toast.add({
                title: 'Depth map generation failed',
                description: `Could not generate depth maps for ${failed} artwork${failed === 1 ? '' : 's'}.`,
                color: 'error',
            })
        }
    } finally {
        bulkGenerating.value = false
        bulkProgress.value = null
    }
}
const {
    reordering,
    visibleOrder,
    orderChanged,
    savingOrder,
    beginReorder,
    cancelReorder,
    saveOrder,
} = useAdminReorder({
    model,
    currentOrder,
    refresh,
    focusToggle: () => reorderButton.value?.$el?.focus(),
})

const canAdd = computed(() => !reordering.value && route.params.model === model)

const openCreate = () => {
    if (!canAdd.value || editorOpen.value) return
    editingEntry.value = undefined
    editTrigger.value = addButton.value?.$el ?? null
    editorOpen.value = true
}

defineShortcuts({
    n: () => {
        if (!canAdd.value || editorOpen.value) return
        if (document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return
        openCreate()
    },
})

const openEdit = (event: MouseEvent, item: AdminItem) => {
    editTrigger.value = event.currentTarget as HTMLButtonElement | null
    editingEntry.value = { id: item.id, data: item.data }
    editorOpen.value = true
}

const finalFocus = () => editTrigger.value

const itemLabel = (item: AdminItem) => {
    const record = item.data
    if ('title' in record && record.title) return record.title
    if ('name' in record && record.name) return record.name
    if ('label' in record && record.label) return record.label
    if ('company' in record && record.company) return record.company
    if ('period' in record && record.period) return record.period
    if ('game' in record && record.game) return record.game
    return showInternalId ? item.id : `Untitled ${meta.entryLabel}`
}

useHead({ title: meta.title })
</script>

<template>
    <UDashboardPanel
        :id="`model-${model}`"
        :ui="{
            root: 'h-full min-h-0',
            body: 'gap-4 p-4 sm:p-6 overflow-y-auto',
        }"
    >
        <template #header>
            <UDashboardNavbar :title="meta.title" :icon="meta.icon">
                <template #right>
                    <UButton
                        icon="mingcute:refresh-2-line"
                        aria-label="Refresh items"
                        variant="ghost"
                        color="neutral"
                        :loading="pending"
                        :disabled="reordering"
                        @click="refresh()"
                    />
                    <UButton
                        ref="addButton"
                        type="button"
                        icon="mingcute:add-line"
                        color="primary"
                        :aria-keyshortcuts="canAdd ? 'N' : undefined"
                        :disabled="!canAdd"
                        @click="openCreate"
                    >
                        Add
                        <UKbd
                            v-if="canAdd"
                            value="n"
                            size="sm"
                            variant="subtle"
                            aria-hidden="true"
                        />
                    </UButton>
                </template>
            </UDashboardNavbar>
        </template>

        <template #body>
            <UAlert
                v-if="error"
                role="alert"
                :title="adminErrorMessage(error, `Failed to load ${meta.title}.`)"
                color="error"
                variant="subtle"
            />

            <div
                v-if="!pending && !error && items.length === 0"
                class="mx-auto flex w-full max-w-sm flex-col items-center gap-3 py-8 text-center"
            >
                <AdminHairlineFigure
                    kind="drawer"
                    :label="`No ${meta.title.toLowerCase()} entries`"
                    class="max-w-xs"
                />
                <p class="text-muted text-sm">No {{ meta.title.toLowerCase() }} entries yet.</p>
            </div>

            <div
                v-if="
                    items.length > 1 || reordering || (model === 'arts' && missingDepthArts.length)
                "
                class="flex flex-wrap items-center justify-end gap-2"
            >
                <UButton
                    v-if="model === 'arts' && missingDepthArts.length"
                    :label="bulkDepthLabel"
                    icon="mingcute:sparkles-line"
                    color="neutral"
                    variant="outline"
                    :loading="bulkGenerating"
                    :disabled="pending || !!busyId || savingOrder || reordering"
                    @click="generateMissingDepths"
                />
                <UButton
                    v-if="items.length > 1 || reordering"
                    ref="reorderButton"
                    data-testid="toggle-reorder"
                    :label="reordering ? 'Cancel' : 'Reorder'"
                    :icon="reordering ? undefined : 'lucide:list-ordered'"
                    color="neutral"
                    variant="outline"
                    :disabled="pending || !!busyId || savingOrder || bulkGenerating"
                    @click="reordering ? cancelReorder() : beginReorder()"
                />
                <UButton
                    v-if="reordering"
                    data-testid="save-order"
                    label="Save order"
                    :loading="savingOrder"
                    :disabled="!orderChanged"
                    @click="saveOrder"
                />
            </div>

            <UiReorderList
                v-model="visibleOrder"
                :items="items"
                :active="reordering"
                :disabled="savingOrder"
                :label="itemLabel"
            >
                <template #default="{ item }">
                    <UCard>
                        <div class="flex flex-wrap items-center justify-between gap-3">
                            <div class="min-w-0 flex-1">
                                <div class="flex flex-wrap items-center gap-2">
                                    <Icon
                                        v-if="showItemIcon && 'icon' in item.data && item.data.icon"
                                        :name="item.data.icon"
                                        class="text-muted size-4 shrink-0"
                                        aria-hidden="true"
                                    />
                                    <span class="font-medium">{{ itemLabel(item) }}</span>
                                    <UBadge
                                        v-if="item.status?.state"
                                        :label="item.status.state"
                                        :color="
                                            item.status.state === 'published'
                                                ? 'success'
                                                : 'warning'
                                        "
                                        variant="subtle"
                                        size="sm"
                                    />
                                    <UBadge
                                        v-if="
                                            model === 'arts' &&
                                            'images' in item.data &&
                                            item.data.images.length
                                        "
                                        :label="
                                            hasPrimaryDepth(item) ? 'Depth ready' : 'No depth map'
                                        "
                                        :color="hasPrimaryDepth(item) ? 'info' : 'neutral'"
                                        variant="subtle"
                                        size="sm"
                                    />
                                </div>
                                <p v-if="showInternalId" class="text-muted mt-1 font-mono text-xs">
                                    {{ item.id }}
                                </p>
                            </div>

                            <div v-if="!reordering" class="flex flex-wrap items-center gap-2">
                                <UButton
                                    label="Edit"
                                    data-testid="edit-entry"
                                    size="xs"
                                    variant="outline"
                                    color="neutral"
                                    @click="openEdit($event, item)"
                                />
                                <UButton
                                    v-if="item.status?.state !== 'published'"
                                    label="Publish"
                                    size="xs"
                                    :loading="busyId === item.id"
                                    @click="publishDocument(item.id, item.status?.draft)"
                                />
                                <UButton
                                    label="Delete"
                                    size="xs"
                                    variant="ghost"
                                    color="error"
                                    :loading="busyId === item.id"
                                    @click="deleteDocument(item.id)"
                                />
                            </div>
                        </div>
                    </UCard>
                </template>
            </UiReorderList>

            <AdminEntryEditor
                v-model:open="editorOpen"
                :model="model"
                :item="editingEntry"
                :final-focus="finalFocus"
                @saved="refresh()"
            />
        </template>
    </UDashboardPanel>
</template>
