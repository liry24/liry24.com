<script setup lang="ts">
import { LazyArtViewer } from '#components'

const route = useRoute()
const overlay = useOverlay()

const { data } = await usePortfolioData('arts')

const modalArtViewer = overlay.create(LazyArtViewer)

const gap = 20
const rowSize = 4
const cards = shallowReactive(new Map<string, HTMLButtonElement>())
const rowSpans = shallowReactive(new Map<string, number>())
const masonryReady = computed(() => data.value.every(({ id }) => rowSpans.has(id)))

function setCard(id: string, element: HTMLButtonElement | null) {
    if (element) {
        cards.set(id, element)
        return
    }

    cards.delete(id)
    rowSpans.delete(id)
}

useResizeObserver(
    computed(() => [...cards.values()]),
    (entries) => {
        for (const { target, borderBoxSize, contentRect } of entries) {
            const id = target.getAttribute('data-art-id')
            if (!id || cards.get(id) !== target) continue

            const height = borderBoxSize[0]?.blockSize ?? contentRect.height
            // Include the vertical gap in the span while the card keeps its intrinsic height.
            if (height > 0) rowSpans.set(id, Math.ceil((height + gap) / rowSize))
        }
    },
    { box: 'border-box' },
)

onMounted(() => {
    const slug = typeof route.query.open === 'string' ? route.query.open : undefined
    const matched = slug ? data.value?.find((entry) => entry.data.slug === slug) : undefined
    if (matched) modalArtViewer.open({ item: matched })
})

useSeoMeta({ title: 'Arts', description: 'A collection of artworks by Liry24.' })
defineOgImage('Home.takumi', { title: 'Liry24', subpath: 'arts' }, { width: 1200, height: 630 })
</script>

<template>
    <div class="arts-gallery">
        <p v-if="!data.length" class="text-muted py-12 text-center text-sm">No artworks yet.</p>
        <div
            v-else
            class="arts-grid"
            :class="{ 'arts-masonry': masonryReady }"
            :style="{ '--arts-gap': `${gap}px`, '--arts-row-size': `${rowSize}px` }"
        >
            <button
                v-for="(item, index) in data"
                :key="item.id"
                :ref="(element) => setCard(item.id, element as HTMLButtonElement | null)"
                type="button"
                :data-art-id="item.id"
                :style="{ '--arts-row-span': rowSpans.get(item.id) }"
                :aria-label="`View ${item.data.title}`"
                class="group bg-muted/50 ring-default/60 hover:ring-accented relative block w-full min-w-0 cursor-pointer overflow-clip rounded-2xl text-left ring-1 transition-shadow duration-200 ease-out focus-visible:outline-2 focus-visible:outline-offset-4 motion-reduce:transition-none"
                @click="modalArtViewer.open({ item })"
            >
                <NuxtImg
                    :src="mediaUrl(item.data.images[0])"
                    :alt="item.data.title"
                    :width="520"
                    format="webp"
                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 520px"
                    decoding="async"
                    :fetchpriority="index < 2 ? 'high' : undefined"
                    :loading="index >= 4 ? 'lazy' : undefined"
                    class="arts-image block h-auto w-full object-cover transition-transform duration-200 ease-out group-hover:scale-[1.02] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
                />

                <div
                    aria-hidden="true"
                    class="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-linear-to-t from-black/80 via-black/35 to-transparent px-4 pt-14 pb-4 text-white opacity-0 transition-opacity duration-200 ease-out group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none"
                >
                    <span
                        class="line-clamp-2 text-base leading-snug font-semibold tracking-tight sm:text-lg"
                    >
                        {{ item.data.title }}
                    </span>

                    <span
                        v-if="item.data.images.length > 1"
                        class="inline-flex shrink-0 items-center gap-1 font-mono text-xs font-medium tabular-nums"
                    >
                        <Icon name="mingcute:photo-album-fill" class="size-4" />
                        <span>{{ item.data.images.length }}</span>
                    </span>
                </div>
            </button>
        </div>
    </div>
</template>

<style scoped>
.arts-gallery {
    container-type: inline-size;
}

.arts-grid {
    display: grid;
    align-items: start;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--arts-gap);
}

.arts-image {
    aspect-ratio: auto 16 / 9;
}

@container (width >= 540px) {
    .arts-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .arts-masonry {
        grid-auto-rows: var(--arts-row-size);
        row-gap: 0;
    }

    .arts-masonry > button {
        grid-row-end: span var(--arts-row-span);
    }
}

@container (width >= 820px) {
    .arts-grid {
        grid-template-columns: repeat(3, minmax(0, 1fr));
    }
}
</style>
