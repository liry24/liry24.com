<script setup lang="ts">
const { arts } = defineProps<{
    arts: Array<PortfolioItem<'arts'>>
}>()

const image = useImage()
const requestUrl = useRequestURL()
const { imagesDomain, siteUrl } = useRuntimeConfig().public
const mediaConfig = { imagesDomain, siteUrl }
const reducedMotion = usePreferredReducedMotion()
const visibility = useDocumentVisibility()

const slides = computed(() =>
    arts.flatMap((art) => {
        const primary = art.data.images[0]
        if (!primary) return []

        const resolved = resolveSameOriginShowcaseImage(
            primary,
            (src, modifiers) => image(src, modifiers),
            requestUrl.origin,
            mediaConfig,
        )

        return [
            {
                id: art.id,
                slug: art.data.slug,
                title: art.data.title,
                src: resolved.src,
                srcset: resolved.srcset,
                sizes: resolved.sizes,
                depthSrc: primary.depth ? sameOriginMediaUrl(primary.depth) : undefined,
            },
        ]
    }),
)

useHead(() => {
    const first = slides.value[0]
    if (!first) return { link: [] }
    return {
        link: [
            {
                key: 'home-showcase-preload',
                rel: 'preload',
                as: 'image',
                href: first.src,
                imagesrcset: first.srcset,
                imagesizes: first.sizes,
                fetchpriority: 'high',
            },
        ],
    }
})

const figureRef = useTemplateRef('figureRef')
const activeIndex = ref(0)
const hovered = ref(false)
const { focused } = useFocusWithin(figureRef)
const manuallyPaused = ref(false)

watch(
    () => slides.value.length,
    (length) => {
        if (length === 0) activeIndex.value = 0
        else if (activeIndex.value >= length) activeIndex.value = 0
    },
)

const currentSlide = computed(() => slides.value[activeIndex.value])

const advanceSlide = () => {
    if (slides.value.length <= 1) return
    activeIndex.value = (activeIndex.value + 1) % slides.value.length
}

const formattedCounter = computed(() => {
    const total = slides.value.length
    const pad = total >= 10 ? 2 : 1
    return `${String(activeIndex.value + 1).padStart(pad, '0')} / ${String(total).padStart(pad, '0')}`
})

const shouldAutoRotate = computed(
    () =>
        slides.value.length > 1 &&
        !hovered.value &&
        !focused.value &&
        !manuallyPaused.value &&
        visibility.value !== 'hidden' &&
        reducedMotion.value !== 'reduce',
)

const { pause, resume } = useIntervalFn(advanceSlide, HOME_ART_SHOWCASE_INTERVAL_MS, {
    immediate: false,
})

const restartRotation = () => {
    if (!import.meta.client) return
    pause()
    if (shouldAutoRotate.value) resume()
}

const nextSlide = () => {
    if (slides.value.length <= 1) return
    advanceSlide()
    restartRotation()
}

const prevSlide = () => {
    if (slides.value.length <= 1) return
    activeIndex.value = (activeIndex.value - 1 + slides.value.length) % slides.value.length
    restartRotation()
}

watch(
    shouldAutoRotate,
    (active) => {
        if (!import.meta.client) return
        if (active) resume()
        else pause()
    },
    { immediate: true },
)

const preloadedUrls = new Set<string>()
const preloadImage = (source: { src?: string; srcset?: string; sizes?: string }) => {
    if (!import.meta.client || !source.src) return
    const cacheKey = `${source.src}|${source.srcset ?? ''}|${source.sizes ?? ''}`
    if (preloadedUrls.has(cacheKey)) return
    preloadedUrls.add(cacheKey)
    const loader = new Image()
    loader.decoding = 'async'
    if (source.sizes) loader.sizes = source.sizes
    if (source.srcset) loader.srcset = source.srcset
    loader.src = source.src
}

watch(
    [activeIndex, () => slides.value],
    () => {
        if (!import.meta.client || slides.value.length <= 1) return
        const upcoming = slides.value[(activeIndex.value + 1) % slides.value.length]
        if (!upcoming) return
        preloadImage(upcoming)
        preloadImage({ src: upcoming.depthSrc })
    },
    { immediate: true },
)
</script>

<template>
    <aside
        v-if="currentSlide"
        data-home-showcase
        aria-label="Featured artworks"
        class="w-full lg:fixed lg:inset-y-0 lg:right-0 lg:z-10 lg:h-dvh lg:w-[44dvw] lg:max-w-184 lg:p-6 xl:p-8"
    >
        <figure
            ref="figureRef"
            class="bg-muted/50 ring-default/70 relative aspect-4/5 max-h-120 w-full overflow-hidden rounded-2xl ring-1 sm:aspect-16/10 sm:max-h-112 lg:aspect-auto lg:h-full lg:max-h-none"
            @mouseenter="hovered = true"
            @mouseleave="hovered = false"
        >
            <Transition name="showcase-fade">
                <div :key="currentSlide.id" class="absolute inset-0">
                    <img-auto-parallax
                        :src="currentSlide.src"
                        :srcset="currentSlide.srcset"
                        :sizes="currentSlide.sizes"
                        :src-depth="currentSlide.depthSrc"
                        :alt="currentSlide.title"
                        :disabled="reducedMotion === 'reduce' || !currentSlide.depthSrc"
                        trigger="page-hover gyro"
                        strength="0.025"
                        smoothing="200"
                        idle="none"
                        decoding="async"
                        :fetchpriority="activeIndex === 0 ? 'high' : undefined"
                        class="block size-full object-cover"
                    />
                </div>
            </Transition>

            <figcaption
                class="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex items-end justify-between gap-4 bg-linear-to-t from-black/80 via-black/35 to-transparent px-5 pt-16 pb-4 text-white sm:px-6 sm:pb-5"
            >
                <NuxtLink
                    :to="`/arts?open=${encodeURIComponent(currentSlide.slug)}`"
                    class="pointer-events-auto line-clamp-1 inline-flex min-h-8 items-center font-[Instrument_Serif] text-2xl leading-tight tracking-tight text-white underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white sm:text-3xl"
                >
                    {{ currentSlide.title }}
                </NuxtLink>

                <div
                    v-if="slides.length > 1"
                    class="pointer-events-auto flex shrink-0 items-center gap-1.5"
                >
                    <span class="mr-1 font-mono text-xs text-white/85 tabular-nums">
                        {{ formattedCounter }}
                    </span>
                    <button
                        type="button"
                        :aria-label="
                            manuallyPaused ? 'Resume artwork rotation' : 'Pause artwork rotation'
                        "
                        :aria-pressed="manuallyPaused"
                        class="inline-flex size-8 cursor-pointer items-center justify-center rounded-full bg-black/45 text-white transition-colors hover:bg-black/65 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white motion-reduce:transition-none"
                        @click="manuallyPaused = !manuallyPaused"
                    >
                        <Icon
                            :name="manuallyPaused ? 'mingcute:play-fill' : 'mingcute:pause-fill'"
                            aria-hidden="true"
                            class="size-4"
                        />
                    </button>
                    <button
                        type="button"
                        aria-label="Previous artwork"
                        class="inline-flex size-8 cursor-pointer items-center justify-center rounded-full bg-black/45 text-white transition-colors hover:bg-black/65 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white motion-reduce:transition-none"
                        @click="prevSlide"
                    >
                        <Icon name="mingcute:left-line" aria-hidden="true" class="size-4" />
                    </button>
                    <button
                        type="button"
                        aria-label="Next artwork"
                        class="inline-flex size-8 cursor-pointer items-center justify-center rounded-full bg-black/45 text-white transition-colors hover:bg-black/65 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white motion-reduce:transition-none"
                        @click="nextSlide"
                    >
                        <Icon name="mingcute:right-line" aria-hidden="true" class="size-4" />
                    </button>
                </div>
            </figcaption>
        </figure>
    </aside>
</template>

<style scoped>
.showcase-fade-enter-active,
.showcase-fade-leave-active {
    transition: opacity 500ms cubic-bezier(0.22, 1, 0.36, 1);
}

.showcase-fade-enter-from,
.showcase-fade-leave-to {
    opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
    .showcase-fade-enter-active,
    .showcase-fade-leave-active {
        transition: none;
    }
}
</style>
