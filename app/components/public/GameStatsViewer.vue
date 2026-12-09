<script setup lang="ts">
import { igdbImageUrl } from '@liry24/igdb/images'

const open = defineModel<boolean>('open', { default: false })

const { game, periods } = defineProps<{
    game: GameStatsDisplay
    periods: Array<GamePeriod>
}>()

const appConfig = useAppConfig()

const coverFailed = ref(false)
watch(
    () => game.cover,
    () => {
        coverFailed.value = false
    },
)

// IGDB covers are upgraded to the retina size; custom cover URLs are used as they are.
const coverSrc = computed(() =>
    coverFailed.value
        ? undefined
        : (igdbImageUrl(game.cover, 'cover_big_2x') ?? game.cover ?? undefined),
)
const iconSrc = computed(() => mediaUrl(game.icon))
const sharePath = computed(() => `/?game=${encodeURIComponent(game.slug)}`)

const summary = computed(() => summarizeGameStats(game, periods))
const sortedPeriods = computed(() => summary.value.sortedPeriods)
const latest = computed(() => summary.value.latest)
const metrics = computed(() => summary.value.metrics)
const primaryMetric = computed(() => summary.value.primaryMetric)
const primaryImage = computed(() => summary.value.primaryImage)
const primaryText = computed(() => summary.value.primaryText)

const selectedMetricKey = ref('')
watch(
    [() => game.slug, () => primaryMetric.value?.key],
    ([slug, key], [prevSlug]) => {
        if (!key) {
            selectedMetricKey.value = ''
            return
        }
        if (
            slug !== prevSlug ||
            !metrics.value.some((item) => item.key === selectedMetricKey.value)
        )
            selectedMetricKey.value = key
    },
    { immediate: true },
)

const activeMetric = computed(
    () => metrics.value.find((item) => item.key === selectedMetricKey.value) ?? primaryMetric.value,
)

const activeLatestValue = computed(() => {
    const key = activeMetric.value?.key
    if (!key) return undefined
    for (let index = sortedPeriods.value.length - 1; index >= 0; index--) {
        const period = sortedPeriods.value[index]
        const found = period?.values.find((value) => value.key === key)
        if (found) return { period: period?.period, value: found }
    }
    return undefined
})

const latestProfileHref = computed(() => {
    for (let index = sortedPeriods.value.length - 1; index >= 0; index--) {
        const href = sortedPeriods.value[index]?.href
        if (href) return href
    }
    return undefined
})

const tableRows = computed(() =>
    [...sortedPeriods.value].reverse().map((period) => {
        const byKey = new Map(period.values.map((value) => [value.key, value]))
        return {
            period,
            cells: metrics.value.map((item) => {
                const value = byKey.get(item.key)
                return {
                    key: item.key,
                    imageSrc: mediaUrl(value?.image),
                    text: formatGameValue(value, item),
                }
            }),
        }
    }),
)
</script>

<template>
    <EntryViewerModal
        v-model:open="open"
        layout="sidebar"
        :title="game.name"
        description="Period stats and rank history"
        :share-path="sharePath"
        :external-href="latestProfileHref"
        external-label="Open profile"
    >
        <template v-if="iconSrc" #leading>
            <img
                :src="iconSrc"
                alt=""
                class="ring-default/70 size-9 shrink-0 rounded-lg object-cover ring-1"
            />
        </template>

        <template v-if="latest?.period" #title-extra>
            <span class="text-muted shrink-0 font-mono text-xs tabular-nums sm:text-sm">
                {{ latest.period }}
            </span>
        </template>

        <template #sidebar>
            <div
                class="bg-muted ring-default/70 relative aspect-3/4 w-24 shrink-0 overflow-hidden rounded-xl shadow-md ring-1 sm:w-28 lg:mx-auto lg:w-full lg:max-w-56"
            >
                <img
                    v-if="coverSrc"
                    :src="coverSrc"
                    :alt="`${game.name} cover`"
                    class="size-full object-cover"
                    @error="coverFailed = true"
                />
                <div
                    v-else
                    class="from-muted to-elevated/60 flex size-full flex-col items-center justify-center gap-2 bg-linear-to-b p-4 text-center"
                >
                    <img
                        v-if="iconSrc"
                        :src="iconSrc"
                        alt=""
                        class="size-14 rounded-xl object-contain"
                    />
                    <Icon
                        v-else
                        name="mingcute:game-2-line"
                        data-icon-ic="false"
                        aria-hidden="true"
                        class="text-muted size-10"
                    />
                    <span class="text-muted line-clamp-2 text-xs font-medium tracking-tight">
                        {{ game.name }}
                    </span>
                </div>
            </div>

            <div class="flex min-w-0 flex-1 flex-col gap-3">
                <div
                    v-if="primaryMetric"
                    class="bg-default ring-default/70 flex items-center gap-3 rounded-xl p-3.5 ring-1"
                >
                    <img
                        v-if="primaryImage"
                        :src="primaryImage"
                        alt=""
                        class="size-10 shrink-0 object-contain"
                    />
                    <div class="min-w-0">
                        <p class="text-muted text-xs">
                            {{ primaryMetric.label }}
                        </p>
                        <p
                            class="text-highlighted truncate text-base font-semibold tabular-nums sm:text-lg"
                        >
                            {{ primaryText }}
                        </p>
                        <p v-if="latest?.period" class="text-muted font-mono text-xs tabular-nums">
                            {{ latest.period }}
                        </p>
                    </div>
                </div>

                <dl class="grid grid-cols-2 gap-3 text-xs sm:text-sm">
                    <div class="bg-default/70 ring-default/60 rounded-xl px-3 py-2.5 ring-1">
                        <dt class="text-muted text-xs">Periods</dt>
                        <dd class="text-highlighted mt-0.5 font-mono font-semibold tabular-nums">
                            {{ sortedPeriods.length }}
                        </dd>
                    </div>
                    <div class="bg-default/70 ring-default/60 rounded-xl px-3 py-2.5 ring-1">
                        <dt class="text-muted text-xs">Metrics</dt>
                        <dd class="text-highlighted mt-0.5 font-mono font-semibold tabular-nums">
                            {{ metrics.length }}
                        </dd>
                    </div>
                </dl>
            </div>
        </template>

        <section
            v-if="activeMetric"
            aria-label="Metric trend chart"
            class="bg-muted/30 ring-default/70 flex flex-col gap-4 rounded-xl p-4 ring-1 sm:p-5"
        >
            <div class="flex flex-wrap items-center justify-between gap-3">
                <div class="min-w-0">
                    <h3 class="text-highlighted text-sm font-semibold tracking-tight sm:text-base">
                        {{ activeMetric.label }}
                    </h3>
                    <p
                        v-if="activeLatestValue"
                        class="text-muted mt-0.5 font-mono text-xs tabular-nums"
                    >
                        Latest ({{ activeLatestValue.period }}):
                        <span class="text-highlighted font-medium">
                            {{ formatGameValue(activeLatestValue.value, activeMetric) }}
                        </span>
                    </p>
                </div>

                <div
                    v-if="metrics.length > 1"
                    role="group"
                    aria-label="Select metric"
                    class="flex flex-wrap items-center gap-1.5"
                >
                    <UButton
                        v-for="item in metrics"
                        :key="item.key"
                        :label="item.label"
                        size="xs"
                        color="neutral"
                        :variant="activeMetric.key === item.key ? 'solid' : 'outline'"
                        :aria-pressed="activeMetric.key === item.key"
                        @click="selectedMetricKey = item.key"
                    />
                </div>
            </div>

            <LazyGameStatsChart :game="game.name" :metric="activeMetric" :periods="sortedPeriods" />
        </section>

        <section aria-label="Period breakdown" class="min-w-0">
            <div v-if="tableRows.length" class="ring-default/70 overflow-x-auto rounded-xl ring-1">
                <table class="w-full text-left text-sm tabular-nums">
                    <caption class="sr-only">
                        {{ game.name }}
                        period stats
                    </caption>
                    <thead class="bg-muted/40">
                        <tr class="text-muted text-xs font-medium">
                            <th scope="col" class="px-3.5 py-2.5">Period</th>
                            <th
                                v-for="itemMetric in metrics"
                                :key="itemMetric.key"
                                scope="col"
                                class="px-3.5 py-2.5"
                            >
                                {{ itemMetric.label }}
                            </th>
                            <th scope="col" class="px-3.5 py-2.5 text-right">Profile</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr
                            v-for="{ period, cells } in tableRows"
                            :key="period.periodKey"
                            class="border-default border-t"
                        >
                            <th
                                scope="row"
                                class="text-highlighted px-3.5 py-2.5 font-medium whitespace-nowrap"
                            >
                                {{ period.period }}
                            </th>
                            <td
                                v-for="cell in cells"
                                :key="cell.key"
                                class="px-3.5 py-2.5 whitespace-nowrap"
                            >
                                <span class="inline-flex items-center gap-1.5">
                                    <img
                                        v-if="cell.imageSrc"
                                        :src="cell.imageSrc"
                                        alt=""
                                        class="size-6 object-contain"
                                    />
                                    {{ cell.text }}
                                </span>
                            </td>
                            <td class="px-3.5 py-2.5 text-right">
                                <UButton
                                    v-if="period.href"
                                    :to="period.href"
                                    target="_blank"
                                    rel="noopener"
                                    variant="ghost"
                                    color="neutral"
                                    size="xs"
                                    :icon="appConfig.ui.icons.external"
                                    :aria-label="`${period.period} external profile`"
                                />
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>
            <p v-else class="text-muted py-6 text-center text-sm">No recorded periods yet.</p>
        </section>

        <template #footer-extra>
            <NuxtLink
                :to="`https://www.igdb.com/games/${encodeURIComponent(game.slug)}`"
                target="_blank"
                rel="noopener"
                class="text-muted hover:text-highlighted text-xs transition-colors"
            >
                Game information by IGDB
            </NuxtLink>
        </template>
    </EntryViewerModal>
</template>
