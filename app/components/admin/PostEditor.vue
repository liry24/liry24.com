<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'
import type { ContentDocumentStatus, ContentSchedule } from 'vite-hub/content'
import { fieldErrors } from 'vite-hub/forms/client'

const { id } = defineProps<{ id?: string }>()

const toast = useToast()
const router = useRouter()
const request = useRequestFetch()

const docId = ref(id ?? '')
const title = ref('')
const slug = ref<string>()
const manualSlug = ref(false)
const tags = ref<Array<string>>([])
const cover = ref<MediaReference | undefined>(undefined)
const authoredAtLocal = ref('')
const order = ref(0)
const body = ref('')
const seoTitle = ref('')
const seoDescription = ref('')
const seoCanonical = ref('')
const seoNoindex = ref(false)
const seoImage = ref<MediaReference | undefined>(undefined)
const status = ref<ContentDocumentStatus | null>(null)
const schedules = ref<Array<ContentSchedule>>([])
const scheduleOpen = ref(false)
const scheduleError = ref('')
const publishMenu = useTemplateRef<{ $el?: HTMLElement }>('publishMenu')
const focusPublishMenu = () => publishMenu.value?.$el ?? null
const { data: tagSuggestions } = useLazyFetch('/api/admin/posts/tags', { server: false })

type PostAction = 'draft' | 'publish' | 'schedule'
const pendingAction = ref<PostAction | 'unschedule' | null>(null)
const previewing = ref(false)
const { uploading, uploadSingle } = useAdminMediaUpload('posts')
const lease = useAdminContentLease({ collection: 'posts', id: docId })
let hydratingDocument = false
const formError = ref('')
const errors = ref<Record<string, string>>({})
// A new post may exist although its save answer was lost: hold further saves until the editor
// checks the posts list, so a retry does not create the post twice.
const unconfirmedNewPost = ref(false)
// A publish or schedule met a newer draft. The editor keeps its input and links the latest draft.
const draftConflict = ref(false)
const showPreview = ref(false)
const previewMounted = ref(false)
const previewError = ref('')
const previewDocument = shallowRef<PostRenderedDocument | null>(null)
const serializeMentions = (source: string, multiline: boolean) =>
    postEditorMentionParts(source, multiline)
        .map((part) => (part.slug ? formatGameMention(part.slug) : part.text))
        .join('')

let previewGeneration = 0
let previewTimer: ReturnType<typeof setTimeout> | undefined
const refreshPreview = async () => {
    const generation = ++previewGeneration
    previewError.value = ''
    try {
        const rendered = await $fetch<PostRenderedDocument>('/api/admin/posts/preview', {
            method: 'POST',
            body: { body: serializeMentions(body.value, true) },
        })
        if (generation === previewGeneration) previewDocument.value = rendered
    } catch (error) {
        if (generation === previewGeneration)
            previewError.value = adminErrorMessage(error, 'Could not render Markdown preview.')
    }
}
watch(showPreview, (visible) => {
    if (!visible) return

    previewMounted.value = true
    void refreshPreview()
})
watch(body, () => {
    if (!showPreview.value) return

    if (previewTimer) clearTimeout(previewTimer)
    previewTimer = setTimeout(() => {
        void refreshPreview()
    }, 180)
})
const games = reactive(new Map<string, GameSearchResult>())
const busy = computed(() => !!pendingAction.value || uploading.value)
const displayTitle = computed(() =>
    gameTitleParts(title.value)
        .map((part) => (part.slug ? (games.get(part.slug)?.name ?? part.slug) : part.text))
        .join(''),
)
provide(postPreviewGamesKey, games)

const rememberGame = (game: GameSearchResult) => {
    games.set(game.slug, game)
}

let loadGeneration = 0
onScopeDispose(() => {
    loadGeneration++
    previewGeneration++
    if (previewTimer) clearTimeout(previewTimer)
})

async function loadMentionedGames(missing: Array<string>, generation: number) {
    const lookups = Array.from({ length: Math.ceil(missing.length / 40) }, async (_, index) => {
        const result = await request('/api/admin/games', {
            query: { slug: missing.slice(index * 40, (index + 1) * 40) },
        })
        if (generation === loadGeneration) result.games.forEach(rememberGame)
    })
    try {
        await Promise.all(lookups)
    } catch {
        if (generation === loadGeneration)
            toast.add({ title: 'Could not load game names', color: 'warning' })
    }
}

const loadDocument = async () => {
    if (!docId.value) return

    const generation = ++loadGeneration
    const doc = await request(`/api/admin/content/posts/${encodeURIComponent(docId.value)}`)
    if (generation !== loadGeneration) return
    if (!isPostData(doc.data)) throw new Error('Invalid post document')

    const post = doc.data
    hydratingDocument = true
    try {
        docId.value = doc.id
        title.value = post.title ?? ''
        slug.value = post.slug ?? doc.id
        tags.value = post.tags ?? []
        cover.value = post.cover
        authoredAtLocal.value = toLocalDatetimeInput(post.authoredAt)
        order.value = post.order ?? 0
        body.value = doc.body ?? ''
        seoTitle.value = post.seo?.title ?? ''
        seoDescription.value = post.seo?.description ?? ''
        seoCanonical.value = post.seo?.canonical ?? ''
        seoNoindex.value = Boolean(post.seo?.noindex)
        seoImage.value = post.seo?.image
        status.value = doc.status
        schedules.value = doc.schedules
        if (showPreview.value) void refreshPreview()
    } finally {
        void nextTick().then(() => {
            hydratingDocument = false
        })
    }

    if (import.meta.server) return

    const missing = [
        ...new Set(
            [
                ...postEditorMentionParts(title.value, false),
                ...postEditorMentionParts(body.value, true),
            ].flatMap(({ slug: gameSlug }) => (gameSlug && !games.has(gameSlug) ? [gameSlug] : [])),
        ),
    ]
    if (missing.length) void loadMentionedGames(missing, generation)
}

if (id) await loadDocument()

watch(
    [
        title,
        body,
        tags,
        cover,
        authoredAtLocal,
        order,
        slug,
        seoTitle,
        seoDescription,
        seoCanonical,
        seoNoindex,
    ],
    () => {
        if (!hydratingDocument) lease.markInput()
    },
    { deep: true },
)

const coverFiles = shallowRef<Array<File>>([])
const uploadCover = async (files: Array<File>) => {
    coverFiles.value = files
    const file = files[0]
    if (!file) return

    try {
        const uploaded = await uploadSingle(file, {
            successTitle: 'Uploaded cover image',
            fallbackError: 'Could not upload cover image.',
        })
        if (uploaded) cover.value = uploaded
    } finally {
        coverFiles.value = []
    }
}

const saveDraft = async (): Promise<{ id: string; digest: string } | undefined> => {
    formError.value = ''
    errors.value = {}
    draftConflict.value = false
    const manualValue = manualSlug.value ? slug.value?.trim() : undefined
    if (manualSlug.value && !manualValue) {
        formError.value = 'Check the highlighted fields.'
        errors.value = { 'data.slug': 'Enter a slug.' }
        return
    }

    const titleParts = postEditorMentionParts(title.value, false)
    const bodyParts = postEditorMentionParts(body.value, true)
    const mentionedSlugs = new Set(
        [...titleParts, ...bodyParts].flatMap((part) => (part.slug ? [part.slug] : [])),
    )
    const mentionedGames = [...mentionedSlugs].flatMap((gameSlug) => {
        const entry = games.get(gameSlug)
        return entry ? [{ slug: entry.slug, igdbId: entry.igdbId }] : []
    })

    const trimmedSeoTitle = seoTitle.value.trim()
    const trimmedSeoDescription = seoDescription.value.trim()
    const trimmedSeoCanonical = seoCanonical.value.trim()
    const seoPayload: PostData['seo'] = {}
    if (trimmedSeoTitle) seoPayload.title = trimmedSeoTitle
    if (trimmedSeoDescription) seoPayload.description = trimmedSeoDescription
    if (trimmedSeoCanonical) seoPayload.canonical = trimmedSeoCanonical
    if (seoNoindex.value) seoPayload.noindex = true
    if (seoImage.value) seoPayload.image = seoImage.value

    const postData: Omit<
        PostData,
        'slug' | 'plainTitle' | 'gameMentions' | 'generateSlugOnPublish'
    > & {
        slug?: string
    } = {
        title: serializeMentions(title.value, false),
        tags: tags.value,
        cover: cover.value,
        authoredAt: toIsoFromLocalInput(authoredAtLocal.value),
        order: Number(order.value) || 0,
    }
    if (manualValue !== undefined) postData.slug = manualValue
    if (Object.keys(seoPayload).length > 0) postData.seo = seoPayload

    const saved = await submitPostDraft({
        id: docId.value || undefined,
        leaseSession: lease.sessionId || undefined,
        data: postData,
        body: serializeMentions(body.value, true),
        mentionedGames: mentionedGames.length ? mentionedGames : undefined,
    })
    if (saved.kind === 'rejected') {
        formError.value = saved.error.message
        errors.value = fieldErrors(saved.error)
        return
    }
    if (saved.id && docId.value && saved.id !== docId.value) {
        formError.value = 'The server answered for a different post. Reload this page.'
        return
    }
    if (saved.kind === 'unconfirmed') {
        if (!saved.id && !docId.value) {
            unconfirmedNewPost.value = true
            return
        }
        // The post exists under this id, so saving again updates it instead of adding another.
        if (saved.id) docId.value = saved.id
        formError.value =
            'Could not confirm which version of the post was saved. Your input is kept; save it again.'
        return
    }

    docId.value = saved.id
    return { id: saved.id, digest: saved.digest }
}

const saveAsAnotherPost = () => {
    unconfirmedNewPost.value = false
    void runPostAction('draft')
}

const actionLabels = {
    draft: { success: 'Saved draft', failure: 'Could not save draft.' },
    publish: { success: 'Published post', failure: 'Could not publish post.' },
    schedule: { success: 'Scheduled publish', failure: 'Could not schedule post.' },
}

const runPostAction = async (
    ...args: [action: 'draft' | 'publish'] | [action: 'schedule', at: string]
) => {
    const [action, at] = args
    if (busy.value || unconfirmedNewPost.value) return

    pendingAction.value = action
    try {
        const saved = await saveDraft()
        if (!saved) {
            if (action === 'schedule') {
                scheduleError.value = unconfirmedNewPost.value
                    ? 'Check the posts list before scheduling.'
                    : 'Check the highlighted fields in the editor before scheduling.'
            }
            return
        }

        if (action !== 'draft') {
            // Publish the version that this save wrote. The server answers 409 when the draft
            // changed after it.
            const target = {
                collection: 'posts' as const,
                id: saved.id,
                digest: saved.digest,
                leaseSession: lease.sessionId || undefined,
            }
            await $fetch('/api/admin/content/publish', {
                method: 'POST',
                body: action === 'schedule' ? { ...target, action, at } : { ...target, action },
            })
        }
        if (action === 'schedule') scheduleOpen.value = false
        toast.add({ title: actionLabels[action].success, color: 'success' })
        if (!id) await router.replace(`/admin/posts/${encodeURIComponent(saved.id)}`)
        else await loadDocument()
    } catch (error) {
        const message = adminErrorMessage(error, actionLabels[action].failure)
        if (action === 'schedule') scheduleError.value = message
        else formError.value = message
        draftConflict.value = adminErrorStatus(error) === 409
    } finally {
        pendingAction.value = null
    }
}

const openSchedule = () => {
    scheduleError.value = ''
    scheduleOpen.value = true
}

const unschedule = async (scheduleId: string) => {
    if (busy.value) return
    scheduleError.value = ''
    pendingAction.value = 'unschedule'
    try {
        await $fetch('/api/admin/content/publish', {
            method: 'POST',
            body: {
                action: 'unschedule',
                scheduleId,
            },
        })
        toast.add({ title: 'Cancelled schedule', color: 'neutral' })
        schedules.value = schedules.value.filter((entry) => entry.id !== scheduleId)
    } catch (error) {
        scheduleError.value = adminErrorMessage(error, 'Could not cancel schedule.')
    } finally {
        pendingAction.value = null
    }
}

const publishActions: Array<DropdownMenuItem> = [
    { label: 'Save draft', icon: 'lucide:save', onSelect: () => void runPostAction('draft') },
    { label: 'Scheduled publish', icon: 'lucide:calendar-clock', onSelect: openSchedule },
]

const openLivePreview = async () => {
    if (!docId.value || busy.value || previewing.value) return
    previewing.value = true
    try {
        await $fetch('/api/admin/preview', { method: 'POST' })
        const target = `/posts/${encodeURIComponent(slug.value?.trim() || docId.value)}`
        window.open(target, '_blank', 'noopener')
    } catch (error) {
        toast.add({
            title: adminErrorMessage(error, 'Could not start draft preview.'),
            color: 'error',
        })
    } finally {
        previewing.value = false
    }
}
</script>

<template>
    <UDashboardPanel
        id="post-editor"
        :ui="{
            root: 'h-full min-h-0',
            body: 'gap-6 p-4 sm:p-6 overflow-y-auto',
        }"
    >
        <template #header>
            <UDashboardNavbar
                :title="id ? `Edit post: ${displayTitle || docId}` : 'New post'"
                icon="mingcute:document-2-fill"
            >
                <template #right>
                    <div class="flex flex-wrap items-center justify-end gap-2">
                        <UBadge
                            v-if="status?.state"
                            :label="status.state"
                            :color="status.state === 'published' ? 'success' : 'warning'"
                            variant="subtle"
                            size="sm"
                        />
                        <UButton
                            :label="showPreview ? 'Edit Markdown' : 'Preview Markdown'"
                            variant="ghost"
                            color="neutral"
                            :disabled="busy"
                            @click="showPreview = !showPreview"
                        />
                        <UButton
                            v-if="docId"
                            label="Preview live page"
                            variant="ghost"
                            color="neutral"
                            icon="lucide:external-link"
                            :loading="previewing"
                            :disabled="busy"
                            @click="openLivePreview"
                        />
                        <UFieldGroup role="group" aria-label="Publish">
                            <UButton
                                label="Publish"
                                color="neutral"
                                :loading="pendingAction === 'publish'"
                                :disabled="busy || unconfirmedNewPost"
                                @click="runPostAction('publish')"
                            />
                            <UDropdownMenu
                                :items="publishActions"
                                :content="{ align: 'end' }"
                                :modal="false"
                                :disabled="busy || unconfirmedNewPost"
                            >
                                <UButton
                                    ref="publishMenu"
                                    aria-label="Publish options"
                                    icon="lucide:chevron-down"
                                    color="neutral"
                                    variant="outline"
                                    :loading="pendingAction === 'draft'"
                                    :disabled="busy || unconfirmedNewPost"
                                />
                            </UDropdownMenu>
                        </UFieldGroup>
                    </div>
                </template>
            </UDashboardNavbar>
        </template>

        <template #body>
            <UiAlert
                v-if="lease.lockedByOther.value"
                class="flex flex-wrap items-center justify-between gap-2"
            >
                <span>
                    {{ lease.holder.value?.user.name || 'Another editor session' }} currently holds
                    the edit lock for this post.
                </span>
                <UButton
                    label="Take over editing"
                    size="xs"
                    variant="outline"
                    color="neutral"
                    :loading="lease.takingOver.value"
                    @click="lease.takeover()"
                />
            </UiAlert>
            <UiAlert
                v-if="unconfirmedNewPost"
                tone="warning"
                class="flex flex-wrap items-center justify-between gap-2"
            >
                <span>
                    Could not confirm whether the new post was saved. Your input is kept here. Check
                    the posts list before saving again, so the post is not created twice.
                </span>
                <span class="flex flex-wrap gap-2">
                    <UButton
                        label="Open posts list"
                        to="/admin/posts"
                        target="_blank"
                        icon="lucide:external-link"
                        size="xs"
                        variant="outline"
                        color="neutral"
                    />
                    <UButton
                        label="Save as another post"
                        size="xs"
                        variant="outline"
                        color="neutral"
                        :disabled="busy"
                        @click="saveAsAnotherPost"
                    />
                </span>
            </UiAlert>
            <UiAlert v-if="formError">{{ formError }}</UiAlert>
            <UiAlert
                v-if="draftConflict && docId"
                tone="warning"
                class="flex flex-wrap items-center justify-between gap-2"
            >
                <span>
                    Your input is kept here. Open the latest draft in a new tab to compare it before
                    you save or publish again.
                </span>
                <UButton
                    label="Open latest draft"
                    :to="`/admin/posts/${encodeURIComponent(docId)}`"
                    target="_blank"
                    icon="lucide:external-link"
                    size="xs"
                    variant="outline"
                    color="neutral"
                />
            </UiAlert>

            <div class="grid gap-4">
                <UiField label="Title" :error="errors['data.title']" required>
                    <AdminPostSlashEditor
                        v-model="title"
                        :games="games"
                        placeholder="Post title"
                        :disabled="!!pendingAction"
                        required
                        @game="rememberGame"
                    />
                </UiField>

                <UiField
                    label="Tags"
                    :error="errors['data.tags']"
                    description="Press Enter to add a tag."
                >
                    <UiTagInput
                        v-model="tags"
                        :suggestions="tagSuggestions?.tags ?? []"
                        :disabled="!!pendingAction"
                    />
                </UiField>
            </div>

            <UiCard class="flex flex-wrap items-center gap-4 p-4">
                <UiField label="Cover image" :description="cover?.pathname">
                    <UiFileInput
                        :value="coverFiles"
                        accept="image/png,image/jpeg,image/webp,image/avif,image/gif"
                        :disabled="busy"
                        @value-change="uploadCover"
                        @reject="
                            toast.add({ title: 'Choose a supported image file', color: 'error' })
                        "
                    >
                        <UiFileInputTrigger>
                            {{ uploading ? 'Uploading…' : 'Choose image' }}
                        </UiFileInputTrigger>
                    </UiFileInput>
                </UiField>
                <img
                    v-if="cover"
                    :src="mediaUrl(cover)"
                    alt="Cover preview"
                    class="h-14 w-24 rounded object-cover"
                />
                <UiButton
                    v-if="cover"
                    variant="ghost"
                    color="error"
                    :disabled="busy"
                    @click="cover = undefined"
                    >Clear</UiButton
                >
            </UiCard>

            <UiField
                label="Body (Markdown)"
                :error="errors.body"
                description="Start with an introductory paragraph for the post excerpt. Type / to insert Markdown or mention a game."
            >
                <UiCard
                    v-if="previewMounted"
                    v-show="showPreview"
                    class="prose dark:prose-invert min-h-80 max-w-none p-4"
                >
                    <div class="grid gap-4">
                        <UiAlert v-if="previewError">{{ previewError }}</UiAlert>
                        <UiAlert v-if="previewDocument?.meta.issues?.length">
                            <ul class="list-disc pl-4">
                                <li v-for="issue in previewDocument.meta.issues" :key="issue">
                                    {{ issue }}
                                </li>
                            </ul>
                        </UiAlert>
                        <PostMarkdownDocument v-if="previewDocument" :value="previewDocument" />
                    </div>
                </UiCard>
                <AdminPostSlashEditor
                    v-show="!showPreview"
                    v-model="body"
                    :games="games"
                    placeholder="Write Markdown…"
                    :disabled="!!pendingAction"
                    multiline
                    @game="rememberGame"
                />
            </UiField>

            <fieldset :disabled="!!pendingAction" class="grid min-w-0 gap-4">
                <UiField
                    label="Authored at"
                    :error="errors['data.authoredAt']"
                    description="Defaults to the time this post is published."
                    class="sm:max-w-sm"
                >
                    <UiInput v-model="authoredAtLocal" type="datetime-local" />
                </UiField>
                <AdminEntrySlug
                    v-model="slug"
                    v-model:manual="manualSlug"
                    :error="errors['data.slug']"
                />
                <details class="border-default rounded-lg border p-4">
                    <summary class="cursor-pointer text-sm font-medium select-none">
                        SEO overrides
                    </summary>
                    <div class="mt-4 grid gap-4">
                        <UiField
                            label="SEO title"
                            :error="errors['data.seo.title']"
                            description="Overrides the post title in search results and link cards."
                        >
                            <UiInput v-model="seoTitle" placeholder="Optional SEO title" />
                        </UiField>
                        <UiField
                            label="SEO description"
                            :error="errors['data.seo.description']"
                            description="Overrides the auto-extracted excerpt for meta descriptions."
                        >
                            <UiInput
                                v-model="seoDescription"
                                placeholder="Optional meta description"
                            />
                        </UiField>
                        <UiField
                            label="Canonical URL"
                            :error="errors['data.seo.canonical']"
                            description="Optional full https:// URL or root-relative /path."
                        >
                            <UiInput v-model="seoCanonical" placeholder="/posts/my-post" />
                        </UiField>
                        <label class="flex w-fit items-center gap-2 text-sm">
                            <input v-model="seoNoindex" type="checkbox" class="accent-current" />
                            Discourage search engines from indexing this post (noindex)
                        </label>
                    </div>
                </details>
            </fieldset>

            <AdminPostScheduleDialog
                v-model:open="scheduleOpen"
                :schedules="schedules"
                :busy="busy"
                :saving="pendingAction === 'schedule'"
                :error="scheduleError"
                :final-focus="focusPublishMenu"
                @schedule="runPostAction('schedule', $event)"
                @unschedule="unschedule"
            />
        </template>
    </UDashboardPanel>
</template>
