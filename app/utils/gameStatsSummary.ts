export function summarizeGameStats(game: GameStatsDisplay, periods: Array<GamePeriod>) {
    const sortedPeriods = [...periods].sort((a, b) => a.order - b.order)
    const latest = sortedPeriods.at(-1)
    const metrics = game.metrics ?? []
    const primaryMetric = metrics.find((item) => item.key === game.primaryMetric) ?? metrics[0]
    const primaryValue = latest?.values.find((value) => value.key === primaryMetric?.key)
    const primaryImage = mediaUrl(primaryValue?.image)
    const primaryText = formatGameValue(primaryValue, primaryMetric)

    return {
        sortedPeriods,
        latest,
        metrics,
        primaryMetric,
        primaryValue,
        primaryImage,
        primaryText,
    }
}
