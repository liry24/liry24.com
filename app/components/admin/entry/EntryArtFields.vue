<script setup lang="ts">
const data = defineModel<AdminEntryData>({ required: true })
defineProps<{ errors: Record<string, string>; busy: boolean }>()
defineEmits<{ busy: [busy: boolean] }>()

const {
    generating,
    error: depthError,
    generateAndUploadFromFile,
    generateAndUploadFromMedia,
} = useAdminArtDepth()

const uploadedFiles = new Map<string, File>()
let depthToken = 0
let inFlightPathname: string | undefined
let inFlightDepth: Promise<void> | null = null

const firstImage = computed(() => data.value.images?.[0])

function startDepthGeneration(pathname: string, runner: () => Promise<MediaReference | undefined>) {
    const token = ++depthToken
    inFlightPathname = pathname
    const pending = (async () => {
        const depth = await runner()
        if (!depth || token !== depthToken) return

        const current = data.value.images ?? []
        const head = current[0]
        if (!head || head.pathname !== pathname) return

        data.value.images = [{ ...head, depth }, ...current.slice(1)]
    })().finally(() => {
        if (token === depthToken) {
            inFlightDepth = null
            inFlightPathname = undefined
        }
    })
    inFlightDepth = pending
    return pending
}

function maybeGenerateForNewPrimary() {
    const primary = firstImage.value
    if (!primary || primary.depth || inFlightPathname === primary.pathname) return

    const localFile = uploadedFiles.get(primary.pathname)
    if (!localFile) return

    void startDepthGeneration(primary.pathname, () => generateAndUploadFromFile(localFile))
}

function handleUploaded(entries: Array<{ file: File; media: MediaReference }>) {
    for (const entry of entries) uploadedFiles.set(entry.media.pathname, entry.file)
    maybeGenerateForNewPrimary()
}

watch(
    () => firstImage.value?.pathname,
    (next, previous) => {
        if (next === previous) return
        if (inFlightPathname && next !== inFlightPathname) {
            depthToken += 1
            inFlightDepth = null
            inFlightPathname = undefined
        }
        maybeGenerateForNewPrimary()
    },
)

async function regenerateDepth() {
    const primary = firstImage.value
    if (!primary || generating.value) return

    const localFile = uploadedFiles.get(primary.pathname)
    await startDepthGeneration(primary.pathname, () =>
        localFile ? generateAndUploadFromFile(localFile) : generateAndUploadFromMedia(primary),
    )
}

async function waitForDepth(timeoutMs = 5000) {
    if (!inFlightDepth || inFlightPathname !== firstImage.value?.pathname) return

    await Promise.race([
        inFlightDepth.catch(() => undefined),
        new Promise<void>((resolve) => {
            setTimeout(resolve, timeoutMs)
        }),
    ])
}

defineExpose({ waitForDepth })
</script>

<template>
    <div class="grid items-start gap-5 sm:grid-cols-[1.2fr_0.8fr]">
        <section class="ui-card grid gap-3 p-4" aria-label="Gallery">
            <AdminEntryImages
                :model-value="data.images ?? []"
                label="Gallery images"
                folder="arts"
                :disabled="busy"
                :error="errors['data.images']"
                required
                multiple
                @update:model-value="data.images = $event"
                @uploaded="handleUploaded"
                @busy="$emit('busy', $event)"
            />
            <p class="ui-description">
                The first image is used on the public gallery and home page.
            </p>
            <div
                v-if="firstImage"
                class="border-default bg-muted/30 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3 py-2 text-xs"
            >
                <div class="flex min-w-0 items-center gap-2.5">
                    <img
                        v-if="firstImage.depth"
                        :src="sameOriginMediaUrl(firstImage.depth)"
                        alt=""
                        aria-hidden="true"
                        class="ring-default size-7 shrink-0 rounded object-cover ring-1"
                    />
                    <span v-if="generating" class="text-toned">
                        Generating parallax depth map…
                    </span>
                    <span v-else-if="firstImage.depth" class="text-toned">
                        Parallax depth map ready
                    </span>
                    <span v-else-if="depthError" class="text-error">
                        {{ depthError }}
                    </span>
                    <span v-else class="text-muted"> No parallax depth map yet </span>
                </div>
                <UButton
                    type="button"
                    size="xs"
                    variant="outline"
                    color="neutral"
                    :disabled="busy || generating"
                    :loading="generating"
                    :label="firstImage.depth ? 'Regenerate' : 'Generate depth'"
                    @click="regenerateDepth"
                />
            </div>
        </section>
        <section class="grid gap-4" aria-label="Artwork details">
            <AdminEntryText
                v-model="data.title"
                label="Title"
                name="data.title"
                :error="errors['data.title']"
                required
            />
            <AdminEntryMarkdown
                v-model="data.description"
                label="Description"
                :error="errors['data.description']"
                :disabled="busy"
            />
            <AdminEntryText
                v-model="data.href"
                label="Artwork URL"
                name="data.href"
                :error="errors['data.href']"
                type="url"
                placeholder="https://"
            />
        </section>
    </div>
</template>
