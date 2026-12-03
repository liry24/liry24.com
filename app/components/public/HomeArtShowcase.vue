<script setup lang="ts">
const isDomElement = (value: unknown): value is Element =>
    typeof value === 'object' &&
    value !== null &&
    'nodeType' in value &&
    value.nodeType === 1 &&
    'getAttribute' in value &&
    typeof value.getAttribute === 'function'

interface ParallaxImageElement extends Element {
    complete: boolean
    naturalWidth: number
    decode?: () => Promise<void>
}

const isParallaxImageElement = (value: unknown): value is ParallaxImageElement =>
    isDomElement(value) &&
    'complete' in value &&
    typeof value.complete === 'boolean' &&
    'naturalWidth' in value &&
    typeof value.naturalWidth === 'number'

const { arts } = defineProps<{
    arts: Array<PortfolioItem<'arts'>>
}>()

const image = useImage()
const requestUrl = useRequestURL()
const { imagesDomain, siteUrl } = useRuntimeConfig().public
const mediaConfig = { imagesDomain, siteUrl }
const mounted = useMounted()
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
const progressFillRef = useTemplateRef('progressFillRef')
const activeIndex = ref(0)
const hovered = ref(false)
const { focused } = useFocusWithin(figureRef)
const manuallyPaused = ref(false)

const slideGeneration = ref(0)
const slideStates = reactive<Record<string, ShowcaseSlideLoadState>>({})
const slideElements = new Map<string, Element>()
const pendingFrames = new Map<string, number>()

const currentSlide = computed(() => slides.value[activeIndex.value])
const activeSlideKey = computed(() =>
    currentSlide.value ? `${currentSlide.value.id}:${slideGeneration.value}` : '',
)

const getSlideState = (key: string): ShowcaseSlideLoadState => slideStates[key] ?? 'loading'
const currentLoadState = computed<ShowcaseSlideLoadState>(() =>
    activeSlideKey.value ? getSlideState(activeSlideKey.value) : 'loading',
)

const cancelPendingFrame = (key: string) => {
    const frameId = pendingFrames.get(key)
    if (frameId === undefined) return
    cancelAnimationFrame(frameId)
    pendingFrames.delete(key)
}

const revealSlide = async (key: string, target: unknown, immediateIfTransition = false) => {
    if (!key) return
    const status = slideStates[key]
    if (status === 'loaded' || status === 'error') return

    if (isParallaxImageElement(target) && typeof target.decode === 'function')
        await target.decode().catch(() => {})

    if (!slideElements.has(key) && key !== activeSlideKey.value) return
    if (slideStates[key] === 'error') return

    // Skip inner reveal fade only when transitioning to an already-cached slide so the outer crossfade plays once.
    if (reducedMotion.value === 'reduce' || (immediateIfTransition && slideGeneration.value > 0)) {
        cancelPendingFrame(key)
        slideStates[key] = 'loaded'
        return
    }

    if (pendingFrames.has(key)) return
    const frameId = requestAnimationFrame(() => {
        pendingFrames.delete(key)
        if (!slideElements.has(key) && key !== activeSlideKey.value) return
        if (slideStates[key] !== 'error') slideStates[key] = 'loaded'
    })
    pendingFrames.set(key, frameId)
}

const bindSlideElement = (key: string, el: unknown) => {
    if (!key) return
    if (!isDomElement(el)) {
        slideElements.delete(key)
        return
    }

    slideElements.set(key, el)
    const checkLoaded = () => {
        if (isParallaxImageElement(el) && el.complete && el.naturalWidth > 0) {
            void revealSlide(key, el, true)
            return true
        }
        return false
    }

    if (checkLoaded()) return

    if (!isParallaxImageElement(el) && typeof customElements !== 'undefined') {
        void customElements.whenDefined('img-auto-parallax').then(() => {
            if (slideElements.get(key) === el) checkLoaded()
        })
    }
}

const onSlideLoad = (event: Event) => {
    const target = event.currentTarget
    if (!isDomElement(target)) return
    const key = target.getAttribute('data-slide-key')
    if (!key) return
    void revealSlide(key, target, false)
}

const onSlideError = (event: Event) => {
    const target = event.currentTarget
    if (!isDomElement(target)) return
    const key = target.getAttribute('data-slide-key')
    if (!key) return
    cancelPendingFrame(key)
    slideStates[key] = 'error'
}

const onSlideAfterLeave = (el: Element) => {
    const key = el.getAttribute('data-slide-key')
    if (!key || key === activeSlideKey.value) return
    cancelPendingFrame(key)
    slideElements.delete(key)
    delete slideStates[key]
}

onBeforeUnmount(() => {
    for (const frameId of pendingFrames.values()) cancelAnimationFrame(frameId)
    pendingFrames.clear()
    slideElements.clear()
})

watch(
    () => currentSlide.value?.id,
    (nextId, prevId) => {
        if (prevId && nextId && nextId !== prevId) slideGeneration.value += 1
    },
)

let elapsedMs = 0
let lastFrameTime: number | null = null

const syncProgressBar = (progress: number) => {
    if (!progressFillRef.value) return
    progressFillRef.value.style.transform = `scaleX(${progress})`
}

const resetProgress = () => {
    elapsedMs = 0
    lastFrameTime = null
    syncProgressBar(0)
}

watch(
    () => slides.value.length,
    (length) => {
        if (length === 0) activeIndex.value = 0
        else if (activeIndex.value >= length) activeIndex.value = 0
        resetProgress()
    },
)

const advanceSlide = () => {
    if (slides.value.length <= 1) return
    activeIndex.value = (activeIndex.value + 1) % slides.value.length
}

const formattedCounter = computed(() => {
    const total = slides.value.length
    const pad = total >= 10 ? 2 : 1
    return `${String(activeIndex.value + 1).padStart(pad, '0')} / ${String(total).padStart(pad, '0')}`
})

const showProgressBar = computed(() => slides.value.length > 1 && reducedMotion.value !== 'reduce')

const shouldAutoRotate = computed(() =>
    canAutoRotateShowcase({
        slideCount: slides.value.length,
        slideLoadState: currentLoadState.value,
        hovered: hovered.value,
        focused: focused.value,
        manuallyPaused: manuallyPaused.value,
        documentHidden: visibility.value === 'hidden',
        reducedMotion: reducedMotion.value === 'reduce',
    }),
)

const { pause: pauseRaf, resume: resumeRaf } = useRafFn(
    ({ timestamp }) => {
        if (!shouldAutoRotate.value) return
        if (lastFrameTime === null) {
            lastFrameTime = timestamp
            return
        }

        const deltaMs = timestamp - lastFrameTime
        lastFrameTime = timestamp
        const step = advanceShowcaseTimer(elapsedMs, deltaMs)
        elapsedMs = step.elapsedMs
        if (step.shouldAdvance) {
            syncProgressBar(0)
            advanceSlide()
            return
        }
        syncProgressBar(step.progress)
    },
    { immediate: false },
)

const nextSlide = () => {
    if (slides.value.length <= 1) return
    resetProgress()
    advanceSlide()
}

const prevSlide = () => {
    if (slides.value.length <= 1) return
    resetProgress()
    activeIndex.value = (activeIndex.value - 1 + slides.value.length) % slides.value.length
}

watch(
    shouldAutoRotate,
    (active) => {
        if (!import.meta.client) return
        lastFrameTime = null
        if (active) resumeRaf()
        else pauseRaf()
    },
    { immediate: true },
)

watch(progressFillRef, (el) => {
    if (el) syncProgressBar(Math.min(1, elapsedMs / HOME_ART_SHOWCASE_INTERVAL_MS))
})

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
        const nextSlideItem = slides.value[(activeIndex.value + 1) % slides.value.length]
        if (nextSlideItem) {
            preloadImage(nextSlideItem)
            preloadImage({ src: nextSlideItem.depthSrc })
        }
        if (slides.value.length > 2) {
            const prevSlideItem =
                slides.value[(activeIndex.value - 1 + slides.value.length) % slides.value.length]
            if (prevSlideItem) {
                preloadImage(prevSlideItem)
                preloadImage({ src: prevSlideItem.depthSrc })
            }
        }
    },
    { immediate: true },
)
</script>

<template>
    <div
        v-if="currentSlide"
        class="w-full lg:pointer-events-none lg:fixed lg:inset-0 lg:z-10 lg:mx-auto lg:flex lg:h-dvh lg:w-full lg:max-w-560 lg:justify-end"
    >
        <aside
            data-home-showcase
            aria-label="Featured artworks"
            class="w-full lg:pointer-events-auto lg:h-dvh lg:w-[46%] lg:p-6 xl:p-8"
        >
            <figure
                ref="figureRef"
                class="bg-muted/50 ring-default/70 relative aspect-4/5 max-h-120 w-full overflow-hidden rounded-2xl ring-1 sm:aspect-16/10 sm:max-h-112 lg:aspect-auto lg:h-full lg:max-h-none"
                @mouseenter="hovered = true"
                @mouseleave="hovered = false"
            >
                <div
                    aria-hidden="true"
                    data-testid="showcase-loading"
                    :class="
                        cn(
                            'showcase-shimmer pointer-events-none absolute inset-0 overflow-hidden transition-opacity duration-300 ease-out motion-reduce:transition-none',
                            currentLoadState === 'loading' ? 'opacity-100' : 'opacity-0',
                        )
                    "
                />

                <div
                    v-if="currentLoadState === 'error'"
                    role="status"
                    data-testid="showcase-error"
                    class="text-toned pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2.5 p-6 text-center"
                >
                    <Icon
                        name="mingcute:image-off-line"
                        aria-hidden="true"
                        class="size-7 opacity-75"
                    />
                    <span class="font-mono text-xs tracking-wide">Preview unavailable</span>
                </div>

                <Transition name="showcase-fade" @after-leave="onSlideAfterLeave">
                    <div
                        :key="activeSlideKey"
                        :data-slide-key="activeSlideKey"
                        class="absolute inset-0"
                    >
                        <img-auto-parallax
                            :ref="(element: unknown) => bindSlideElement(activeSlideKey, element)"
                            :data-slide-key="activeSlideKey"
                            :src="currentSlide.src"
                            :srcset="currentSlide.srcset"
                            :sizes="currentSlide.sizes"
                            :src-depth="currentSlide.depthSrc"
                            :alt="currentSlide.title"
                            :disabled="
                                !mounted || reducedMotion === 'reduce' || !currentSlide.depthSrc
                            "
                            trigger="hover gyro"
                            trigger-hover-target="document"
                            multiplier="-1"
                            strength="0.025"
                            smoothing="200"
                            focus-blur="0.3"
                            focus-blur-on="hover"
                            idle="none"
                            decoding="async"
                            :fetchpriority="activeIndex === 0 ? 'high' : undefined"
                            :class="
                                cn(
                                    'block size-full object-cover transition-[opacity,transform] duration-600 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:scale-100 motion-reduce:transition-none',
                                    getSlideState(activeSlideKey) === 'loaded'
                                        ? 'scale-100 opacity-100'
                                        : 'scale-[1.012] opacity-0',
                                )
                            "
                            @load="onSlideLoad"
                            @error="onSlideError"
                        />
                    </div>
                </Transition>

                <figcaption
                    class="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex items-end justify-between gap-4 bg-linear-to-t from-black/80 via-black/35 to-transparent px-5 pt-16 pb-5 text-white sm:px-6 sm:pb-6"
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
                                manuallyPaused
                                    ? 'Resume artwork rotation'
                                    : 'Pause artwork rotation'
                            "
                            :aria-pressed="manuallyPaused"
                            class="inline-flex size-8 cursor-pointer items-center justify-center rounded-full bg-black/45 text-white transition-colors hover:bg-black/65 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white motion-reduce:transition-none"
                            @click="manuallyPaused = !manuallyPaused"
                        >
                            <Icon
                                :name="
                                    manuallyPaused ? 'mingcute:play-fill' : 'mingcute:pause-fill'
                                "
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

                <div
                    v-if="showProgressBar"
                    aria-hidden="true"
                    data-testid="showcase-progress"
                    class="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-0.75 bg-white/20"
                >
                    <div
                        ref="progressFillRef"
                        data-testid="showcase-progress-fill"
                        :data-state="shouldAutoRotate ? 'running' : 'paused'"
                        :class="
                            cn(
                                'h-full w-full origin-left transition-colors duration-200 motion-reduce:transition-none',
                                shouldAutoRotate ? 'bg-white/90' : 'bg-white/45',
                            )
                        "
                        style="transform: scaleX(0)"
                    />
                </div>
            </figure>
        </aside>
    </div>
</template>

<style scoped>
.showcase-shimmer::after {
    content: '';
    position: absolute;
    inset: 0;
    transform: translateX(-100%);
    background: linear-gradient(
        110deg,
        transparent 25%,
        color-mix(in srgb, var(--ui-text-highlighted) 6%, transparent) 50%,
        transparent 75%
    );
    animation: showcase-shimmer-sweep 2s cubic-bezier(0.22, 1, 0.36, 1) infinite;
}

@keyframes showcase-shimmer-sweep {
    0% {
        transform: translateX(-100%);
    }
    100% {
        transform: translateX(100%);
    }
}

.showcase-fade-enter-active,
.showcase-fade-leave-active {
    transition: opacity 500ms cubic-bezier(0.22, 1, 0.36, 1);
}

.showcase-fade-enter-from,
.showcase-fade-leave-to {
    opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
    .showcase-shimmer::after {
        animation: none;
    }

    .showcase-fade-enter-active,
    .showcase-fade-leave-active {
        transition: none;
    }
}
</style>
