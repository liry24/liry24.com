<script setup lang="ts">
const colorMode = useColorMode()
const appConfig = useAppConfig()
let themeTransition: ViewTransition | undefined

const nextTheme = computed(() => (colorMode.value === 'dark' ? 'light' : 'dark'))
const themeIcon = computed(() =>
    nextTheme.value === 'dark' ? appConfig.ui.icons.light : appConfig.ui.icons.dark,
)

const switchTheme = () => {
    colorMode.preference = nextTheme.value
}

const resolveTransitionOrigin = (event: MouseEvent) => {
    if (event.clientX !== 0 || event.clientY !== 0) return { x: event.clientX, y: event.clientY }

    const target = event.currentTarget
    if (
        target &&
        typeof target === 'object' &&
        'getBoundingClientRect' in target &&
        typeof target.getBoundingClientRect === 'function'
    ) {
        const rect = (target as Element).getBoundingClientRect()
        if (rect.width > 0 || rect.height > 0)
            return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
    }

    return { x: window.innerWidth / 2, y: window.innerHeight / 2 }
}

const startViewTransition = (event: MouseEvent) => {
    if (
        !document.startViewTransition ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
        switchTheme()
        return
    }

    const { x, y } = resolveTransitionOrigin(event)
    const endRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y),
    )

    const root = document.documentElement
    root.classList.add('theme-transition')
    const transition = document.startViewTransition(async () => {
        switchTheme()
        await nextTick()
    })
    themeTransition = transition

    const clearThemeTransition = () => {
        if (themeTransition !== transition) return
        themeTransition = undefined
        root.classList.remove('theme-transition')
    }
    void transition.finished.then(clearThemeTransition, clearThemeTransition)
    void transition.ready.then(
        () => {
            root.animate(
                {
                    clipPath: [
                        `circle(0px at ${x}px ${y}px)`,
                        `circle(${endRadius}px at ${x}px ${y}px)`,
                    ],
                },
                {
                    duration: 500,
                    easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
                    pseudoElement: '::view-transition-new(root)',
                },
            )
        },
        () => undefined,
    )
}
</script>

<template>
    <ClientOnly>
        <UButton
            :aria-label="`Switch to ${nextTheme} mode`"
            :icon="themeIcon"
            color="neutral"
            variant="ghost"
            size="sm"
            class="rounded-full p-2"
            @click="startViewTransition"
        />
        <template #fallback>
            <div class="size-8" />
        </template>
    </ClientOnly>
</template>

<style>
:root.theme-transition::view-transition-old(root),
:root.theme-transition::view-transition-new(root) {
    animation: none;
    mix-blend-mode: normal;
}

:root.theme-transition::view-transition-new(root) {
    z-index: 9999;
}

:root.theme-transition::view-transition-old(root) {
    z-index: 1;
}
</style>
