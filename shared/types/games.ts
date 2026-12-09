import type { GameRecordData, GameStatsRecordData, PortfolioItem } from '../types/content.js'

type NullableOptional<T> = {
    [K in keyof T]: undefined extends T[K] ? T[K] | null : T[K]
}

type GamePosition = NullableOptional<GameRecordData['metrics'][number]['positions'][number]>

export type GameMetric = Omit<NullableOptional<GameRecordData['metrics'][number]>, 'positions'> & {
    positions?: Array<GamePosition> | null
}

export type GameValue = NullableOptional<GameStatsRecordData['values'][number]>

type GameData = Omit<NullableOptional<GameRecordData>, 'order' | 'metrics'> & {
    metrics?: Array<GameMetric> | null
}

export type GameSearchResult = Pick<GameData, 'igdbId' | 'slug' | 'name' | 'cover' | 'icon'> & {
    id?: string
}

export type GameSearchSource = 'igdb' | 'emulator'

export interface GameSearchResponse {
    games: Array<GameSearchResult>
    warning: string
    source?: GameSearchSource
}

export interface GameCatalogItem {
    id: string
    data: GameRecordData
}

export interface GameCatalogMeta {
    postCount: number
    publishedMetricKeys: Array<string>
    draftMetricStatIds: Record<string, Array<string>>
}

export interface GameCatalogResponse {
    items: Array<GameCatalogItem>
    meta?: Record<string, GameCatalogMeta>
}

export type GameMentionData = Pick<GameData, 'name' | 'slug' | 'icon' | 'cover'>

export type GameStatsDisplay = Pick<
    GameData,
    'name' | 'slug' | 'cover' | 'icon' | 'primaryMetric' | 'metrics'
>

export interface GameStatsPage {
    items: Array<PortfolioItem<'gameStats'>>
    total: number
    games: Array<{ id: string; data: GameStatsDisplay }>
}

export type GamePeriod = Pick<GameStatsRecordData, 'period' | 'periodKey' | 'order'> & {
    values: Array<GameValue>
    href?: string | null
}

export interface StatGameEntry {
    id: string
    data: GameStatsDisplay
    periods: Array<GamePeriod>
}
