<script setup lang="ts">
const route = useRoute()

const tabs = [
    {
        label: 'home',
        to: '/',
        title: 'Liry24',
    },
    {
        label: 'arts',
        to: '/arts',
    },
    {
        label: 'works',
        to: '/works',
    },
    {
        label: 'posts',
        to: '/posts',
    },
]

const activeTab = computed(() =>
    tabs.find((tab) => (tab.to === '/' ? route.path === '/' : route.path.startsWith(tab.to))),
)
const title = computed(() => activeTab.value?.title ?? activeTab.value?.label ?? 'Liry24')
const showIgdbAttribution = computed(() => route.path === '/' || route.path.startsWith('/posts'))
const previewActive = useState<boolean>('content-preview-active', () => false)
const exitingPreview = ref(false)
const exitPreview = async () => {
    if (exitingPreview.value) return
    exitingPreview.value = true
    try {
        await $fetch('/api/admin/preview', { method: 'DELETE' })
        previewActive.value = false
        window.location.reload()
    } finally {
        exitingPreview.value = false
    }
}
</script>

<template>
    <div class="group/layout flex min-h-dvh flex-col">
        <div
            v-if="previewActive"
            role="status"
            class="border-warning/40 bg-warning/10 text-default flex flex-wrap items-center justify-between gap-3 border-b px-5 py-2 text-sm sm:px-8 lg:px-12"
        >
            <span class="font-medium">Draft preview active — showing unpublished content.</span>
            <UButton
                label="Exit preview"
                size="xs"
                variant="outline"
                color="neutral"
                :loading="exitingPreview"
                @click="exitPreview"
            />
        </div>
        <MotionConfig
            :transition="{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }"
            reduced-motion="user"
        >
            <div
                class="layout-width mx-auto flex w-full max-w-6xl flex-1 flex-col gap-10 px-5 pt-8 pb-14 transition-[max-width] duration-450 ease-[cubic-bezier(0.22,1,0.36,1)] group-has-data-home-showcase/layout:max-w-560 motion-reduce:transition-none sm:gap-12 sm:px-8 sm:pt-10 lg:px-12 lg:pt-12"
            >
                <header
                    class="flex w-full flex-col items-start gap-4 sm:flex-row sm:items-end sm:justify-between lg:flex-col lg:items-start group-has-data-home-showcase/layout:lg:w-1/2"
                >
                    <NuxtLink
                        to="/"
                        class="inline-flex min-h-11 max-w-full items-center rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 sm:min-h-14"
                    >
                        <HyperText
                            :text="title"
                            :duration="450"
                            as="h1"
                            class="text-highlighted font-[Instrument_Serif] text-5xl leading-none tracking-[-0.02em] sm:text-6xl lg:text-7xl"
                        />
                    </NuxtLink>

                    <div class="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <nav
                            aria-label="Primary"
                            class="text-muted flex flex-wrap items-center gap-1 font-mono text-sm font-medium sm:gap-1.5"
                        >
                            <NuxtLink
                                v-for="tab in tabs"
                                :key="tab.to"
                                :to="tab.to"
                                :aria-current="activeTab === tab ? 'page' : undefined"
                                :class="
                                    cn(
                                        'hover:text-highlighted inline-flex min-h-8 items-center rounded-md px-2 py-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 motion-reduce:transition-none',
                                        activeTab === tab && 'text-highlighted',
                                    )
                                "
                            >
                                {{ tab.label }}
                            </NuxtLink>
                        </nav>

                        <ColorModeButton />
                    </div>
                </header>

                <main class="contents">
                    <slot />
                </main>
            </div>

            <footer
                class="layout-width mx-auto w-full max-w-6xl px-5 pb-8 transition-[max-width] duration-450 ease-[cubic-bezier(0.22,1,0.36,1)] group-has-data-home-showcase/layout:max-w-560 motion-reduce:transition-none sm:px-8 sm:pb-10 lg:px-12"
            >
                <div
                    class="layout-width flex w-full flex-col gap-5 transition-[width] duration-450 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none group-has-data-home-showcase/layout:lg:w-1/2"
                >
                    <USeparator decorative />

                    <div
                        class="text-muted flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm"
                    >
                        <NuxtLink
                            v-if="showIgdbAttribution"
                            to="https://www.igdb.com"
                            target="_blank"
                            rel="noopener noreferrer"
                            class="hover:text-default inline-flex min-h-6 items-center text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 motion-reduce:transition-none"
                        >
                            Game data by IGDB
                        </NuxtLink>
                        <p class="ms-auto leading-none text-nowrap tabular-nums">
                            {{ new Date().getFullYear() }} © Liry24
                        </p>
                    </div>
                </div>
            </footer>
        </MotionConfig>
    </div>
</template>

<style scoped>
:global(:root:active-view-transition-type(post-cards) .layout-width) {
    transition: none;
}
</style>
