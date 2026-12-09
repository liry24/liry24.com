<script lang="ts">
const chartTooltipConfig = {
    portal: true,
    content: { collisionPadding: 16, sticky: 'always' },
} as const

const isRankPoint = (value: unknown): value is RankPoint =>
    typeof value === 'object' &&
    value !== null &&
    'record' in value &&
    typeof value.record === 'object' &&
    value.record !== null &&
    'period' in value &&
    typeof value.period === 'object' &&
    value.period !== null
</script>

<script setup lang="ts">
const { game, metric, periods } = defineProps<{
    game: string
    metric: GameMetric
    periods: Array<GamePeriod>
}>()

const gradientId = useId().replaceAll(':', '')
const hasPoints = computed(() =>
    periods.some((period) => period.values.some((value) => value.key === metric.key)),
)
const definition = computed(() => gameChart(periods, metric, gradientId))
const tooltipData = (value: unknown) => {
    if (!isRankPoint(value)) return null
    return {
        imageSrc: mediaUrl(value.record.image),
        period: value.period.period,
        formatted: formatGameValue(value.record, metric),
    }
}
</script>

<template>
    <UChart
        v-if="hasPoints"
        type="area"
        curve="monotone"
        :definition
        :height="280"
        :tooltip="chartTooltipConfig"
        :aria-label="`${game} ${metric.label} history`"
    >
        <template #tooltip="{ primaryPoint }">
            <template v-for="tip in [tooltipData(primaryPoint.datum)]" :key="0">
                <div v-if="tip" class="flex items-center gap-2.5">
                    <img
                        v-if="tip.imageSrc"
                        :src="tip.imageSrc"
                        alt=""
                        class="size-8 object-contain"
                    />
                    <div>
                        <p class="text-muted text-xs">
                            {{ tip.period }}
                        </p>
                        <p class="font-medium tabular-nums">
                            {{ tip.formatted }}
                        </p>
                    </div>
                </div>
            </template>
        </template>
    </UChart>
    <p v-else class="text-muted py-12 text-center text-sm">
        No recorded values for {{ metric.label }} yet.
    </p>
</template>
