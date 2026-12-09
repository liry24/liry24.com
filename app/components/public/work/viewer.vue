<script setup lang="ts">
const open = defineModel<boolean>('open', { default: false })

const { item } = defineProps<{
    item: PortfolioItem<'works'>
}>()

const images = computed(() => (item.data.image ? [item.data.image] : []))
const hostname = computed(() => {
    if (!item.data.href) return undefined
    try {
        return new URL(item.data.href).hostname.replace(/^www\./, '')
    } catch {
        return undefined
    }
})
const hasMeta = computed(() =>
    Boolean(item.data.category || item.data.price || item.data.authoredAt || hostname.value),
)
</script>

<template>
    <EntryViewerModal
        v-model:open="open"
        :title="item.data.title"
        description="Work details"
        :has-media="images.length > 0"
        :share-path="`/works?open=${encodeURIComponent(item.data.slug)}`"
        :external-href="item.data.href"
        external-label="Visit project"
    >
        <template #trigger>
            <slot />
        </template>

        <template v-if="item.data.icon" #leading>
            <span
                class="bg-muted ring-default/70 inline-grid size-10 shrink-0 place-items-center rounded-xl ring-1"
            >
                <Icon
                    :name="item.data.icon"
                    data-icon-ic="false"
                    class="text-highlighted size-5"
                    aria-hidden="true"
                />
            </span>
        </template>

        <template v-if="images.length" #media>
            <ArtCarousel
                :data="images"
                :title="item.data.title"
                enlarge-test-id="enlarge-work-image"
            />
        </template>

        <template v-if="hasMeta" #meta>
            <dl class="border-default grid grid-cols-2 gap-x-6 gap-y-3 border-b pb-4 text-sm">
                <div v-if="item.data.category" class="min-w-0">
                    <dt class="text-muted text-xs">Category</dt>
                    <dd class="text-highlighted mt-0.5 font-medium wrap-break-word">
                        {{ item.data.category }}
                    </dd>
                </div>
                <div v-if="item.data.price" class="min-w-0">
                    <dt class="text-muted text-xs">Price</dt>
                    <dd class="text-highlighted mt-0.5 font-mono font-medium tabular-nums">
                        {{ item.data.price }}
                    </dd>
                </div>
                <div v-if="item.data.authoredAt" class="min-w-0">
                    <dt class="text-muted text-xs">Released</dt>
                    <dd class="text-highlighted mt-0.5 font-mono tabular-nums">
                        <NuxtTime :datetime="item.data.authoredAt" date-style="medium" />
                    </dd>
                </div>
                <div v-if="hostname" class="min-w-0">
                    <dt class="text-muted text-xs">Link</dt>
                    <dd class="text-toned mt-0.5 truncate font-mono text-xs sm:text-sm">
                        {{ hostname }}
                    </dd>
                </div>
            </dl>
        </template>

        <Markdown
            v-if="item.data.description"
            :value="item.data.description"
            :plugins="[postMarkdownSecurity]"
            class="min-w-0 text-sm leading-relaxed wrap-break-word *:first:mt-0 *:last:mb-0"
        />
    </EntryViewerModal>
</template>
