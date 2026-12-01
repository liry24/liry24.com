export default defineEventHandler(async (): Promise<GameStatsPage> => {
    return await getPublishedGameStatsPage()
})
