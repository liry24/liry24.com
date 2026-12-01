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
const titleHovered = ref(false)
const originalTitle = computed(() => activeTab.value?.title ?? activeTab.value?.label ?? 'Liry24')
const title = computed(() => (titleHovered.value ? 'back to home' : originalTitle.value))

watch(
    () => route.path,
    () => {
        titleHovered.value = false
    },
)
</script>

<template>
    <div class="flex flex-col items-start gap-16 lg:gap-24">
        <MotionConfig
            :transition="{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }"
            reduced-motion="user"
        >
            <div class="my-12 flex min-h-dvh w-full flex-col gap-12 px-8">
                <header
                    class="flex w-full items-center justify-between gap-3 lg:flex-col lg:items-start"
                >
                    <NuxtLink
                        to="/"
                        class="flex min-h-11 max-w-full items-center justify-center gap-2.5 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 sm:min-h-14 sm:gap-3"
                    >
                        <HyperText
                            :text="title"
                            :duration="450"
                            as="h1"
                            class="text-highlighted font-[Instrument_Serif] text-7xl leading-none tracking-tight"
                        />
                    </NuxtLink>

                    <div class="flex items-center gap-1.5 sm:gap-2">
                        <nav
                            aria-label="Primary"
                            class="text-muted flex items-center font-mono text-sm font-medium"
                        >
                            <NuxtLink
                                v-for="tab in tabs"
                                :key="tab.to"
                                :to="tab.to"
                                :aria-current="activeTab === tab ? 'page' : undefined"
                                :class="
                                    cn(
                                        'hover:text-highlighted rounded-md px-2 py-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 motion-reduce:transition-none',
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

            <footer class="@container mb-8 flex w-full flex-col items-center gap-3 sm:mb-10">
                <USeparator decorative />

                <div
                    class="text-muted mt-6 flex w-full flex-wrap items-center justify-end gap-x-4 gap-y-2 text-sm sm:px-6"
                >
                    <p class="leading-none text-nowrap">{{ new Date().getFullYear() }} © Liry24</p>
                </div>
            </footer>
        </MotionConfig>
    </div>
</template>
