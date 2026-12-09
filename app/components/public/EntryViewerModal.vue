<script setup lang="ts">
const open = defineModel<boolean>('open', { default: false })

const {
    title,
    description = 'Entry details',
    layout = 'split',
    hasMedia = true,
    sharePath,
    externalHref,
    externalLabel = 'Open link',
} = defineProps<{
    title: string
    description?: string
    layout?: 'split' | 'sidebar'
    hasMedia?: boolean
    sharePath?: string
    externalHref?: string
    externalLabel?: string
}>()

const appConfig = useAppConfig()
const { restoreFocus } = useViewerModal(open)
const { isSupported: isCopySupported, copy, copied } = useClipboard()

const isWide = computed(() => layout === 'sidebar' || hasMedia)

const copyShareLink = () => {
    if (!sharePath || !import.meta.client) return
    void copy(new URL(sharePath, window.location.origin).href)
}
</script>

<template>
    <UModal
        v-model:open="open"
        :title="title"
        :description="description"
        :content="{ onCloseAutoFocus: restoreFocus }"
        :ui="{
            content: cn(
                'divide-y-0 overflow-hidden rounded-2xl p-0 shadow-2xl',
                isWide
                    ? 'max-h-[calc(100dvh-2rem)] w-[calc(100vw-1.5rem)] max-w-6xl sm:max-h-[calc(100dvh-3rem)] sm:w-[calc(100vw-3rem)] lg:h-[min(calc(100dvh-4rem),54rem)]'
                    : 'max-h-[calc(100dvh-2rem)] w-[calc(100vw-1.5rem)] max-w-2xl sm:max-h-[calc(100dvh-3rem)] sm:min-h-112 sm:w-[calc(100vw-3rem)]',
            ),
        }"
    >
        <slot name="trigger" />

        <template #content>
            <div
                v-if="layout === 'sidebar'"
                class="flex min-h-0 flex-1 flex-col overflow-hidden lg:h-full"
            >
                <header
                    class="border-default flex items-center justify-between gap-3 border-b px-5 py-4 sm:px-6"
                >
                    <div class="flex min-w-0 flex-1 items-center gap-3">
                        <slot name="leading" />
                        <div class="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                            <h2
                                class="text-highlighted min-w-0 text-lg font-semibold tracking-tight wrap-break-word sm:text-xl lg:text-2xl"
                            >
                                {{ title }}
                            </h2>
                            <slot name="title-extra" />
                        </div>
                    </div>

                    <UButton
                        aria-label="Close"
                        :icon="appConfig.ui.icons.close"
                        variant="ghost"
                        color="neutral"
                        size="md"
                        square
                        class="shrink-0"
                        @click="open = false"
                    />
                </header>

                <div
                    class="grid min-h-0 flex-1 overflow-x-hidden overflow-y-auto lg:grid-cols-[minmax(15rem,17.5rem)_minmax(0,1fr)] lg:overflow-hidden"
                >
                    <aside
                        v-if="$slots.sidebar"
                        class="bg-muted/45 border-default flex flex-row items-center gap-4 border-b p-4 sm:gap-5 sm:p-6 lg:flex-col lg:items-stretch lg:overflow-y-auto lg:border-e lg:border-b-0 dark:bg-neutral-950/60"
                    >
                        <slot name="sidebar" />
                    </aside>

                    <div
                        class="flex min-h-0 min-w-0 flex-1 flex-col gap-5 p-4 sm:p-6 lg:overflow-y-auto"
                    >
                        <slot />
                    </div>
                </div>

                <footer
                    v-if="externalHref || sharePath || $slots['footer-extra']"
                    class="border-default bg-muted/30 flex flex-wrap items-center justify-between gap-2 border-t px-5 py-3.5 sm:px-6"
                >
                    <div class="flex flex-wrap items-center gap-3">
                        <UButton
                            v-if="externalHref"
                            :to="externalHref"
                            target="_blank"
                            rel="noopener"
                            :label="externalLabel"
                            :trailing-icon="appConfig.ui.icons.external"
                            color="neutral"
                        />
                        <slot name="footer-extra" />
                    </div>

                    <ClientOnly>
                        <UButton
                            v-if="sharePath && isCopySupported"
                            :icon="copied ? appConfig.ui.icons.copyCheck : appConfig.ui.icons.copy"
                            :label="copied ? 'Copied' : 'Copy link'"
                            variant="ghost"
                            color="neutral"
                            size="sm"
                            class="ms-auto"
                            @click="copyShareLink"
                        />
                    </ClientOnly>
                </footer>
            </div>

            <div
                v-else
                :class="
                    cn(
                        'grid min-h-0 flex-1 overflow-x-hidden overflow-y-auto',
                        hasMedia &&
                            'lg:h-full lg:grid-cols-[minmax(0,1.45fr)_minmax(20rem,0.9fr)] lg:overflow-hidden',
                    )
                "
            >
                <div
                    v-if="hasMedia && $slots.media"
                    class="bg-muted/45 border-default flex min-h-72 min-w-0 flex-col justify-center border-b p-4 sm:min-h-96 sm:p-6 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:border-e lg:border-b-0 lg:p-8 dark:bg-neutral-950/60"
                >
                    <slot name="media" />
                </div>

                <div class="flex min-h-0 min-w-0 flex-col lg:h-full">
                    <header
                        class="border-default flex items-center justify-between gap-3 border-b px-5 py-4 sm:px-6"
                    >
                        <div class="flex min-w-0 flex-1 items-center gap-3">
                            <slot name="leading" />
                            <h2
                                class="text-highlighted min-w-0 text-lg font-semibold tracking-tight wrap-break-word sm:text-xl lg:text-2xl"
                            >
                                {{ title }}
                            </h2>
                        </div>

                        <UButton
                            aria-label="Close"
                            :icon="appConfig.ui.icons.close"
                            variant="ghost"
                            color="neutral"
                            size="md"
                            square
                            class="shrink-0"
                            @click="open = false"
                        />
                    </header>

                    <div
                        class="flex min-h-0 flex-1 flex-col gap-5 px-5 py-5 sm:px-6 lg:overflow-y-auto"
                    >
                        <div v-if="$slots.meta" class="min-w-0">
                            <slot name="meta" />
                        </div>

                        <div v-if="$slots.default" class="min-w-0">
                            <slot />
                        </div>
                    </div>

                    <footer
                        v-if="externalHref || sharePath || $slots['footer-extra']"
                        class="border-default bg-muted/30 flex flex-wrap items-center justify-between gap-2 border-t px-5 py-3.5 sm:px-6"
                    >
                        <div class="flex flex-wrap items-center gap-2">
                            <UButton
                                v-if="externalHref"
                                :to="externalHref"
                                target="_blank"
                                rel="noopener"
                                :label="externalLabel"
                                :trailing-icon="appConfig.ui.icons.external"
                                color="neutral"
                            />
                            <slot name="footer-extra" />
                        </div>

                        <ClientOnly>
                            <UButton
                                v-if="sharePath && isCopySupported"
                                :icon="
                                    copied ? appConfig.ui.icons.copyCheck : appConfig.ui.icons.copy
                                "
                                :label="copied ? 'Copied' : 'Copy link'"
                                variant="ghost"
                                color="neutral"
                                size="sm"
                                class="ms-auto"
                                @click="copyShareLink"
                            />
                        </ClientOnly>
                    </footer>
                </div>
            </div>
        </template>
    </UModal>
</template>
