import type { Node } from 'comark'
import type { z } from 'zod'

import type {
    artFieldsSchema,
    careerFieldsSchema,
    contentCollectionNames,
    gameFieldsSchema,
    gameStatsFieldsSchema,
    postFieldsSchema,
    skillFieldsSchema,
    socialFieldsSchema,
    workFieldsSchema,
} from '../utils/contentSchemas.js'
import type { GameMentionData, GameStatsPage } from './games.js'

export interface MediaReference {
    pathname: string
    contentType?: string
    size?: number
}

export interface ArtImageReference extends MediaReference {
    depth?: MediaReference
}

export type ContentCollectionName = (typeof contentCollectionNames)[number]

export type PortfolioCollectionName = Exclude<ContentCollectionName, 'posts'>

export type PostData = z.infer<typeof postFieldsSchema>
export type WorkData = z.infer<typeof workFieldsSchema>
export type ArtData = z.infer<typeof artFieldsSchema>
export type CareerData = z.infer<typeof careerFieldsSchema>
export type SkillData = z.infer<typeof skillFieldsSchema>
export type GameRecordData = z.infer<typeof gameFieldsSchema>
export type GameStatsRecordData = z.infer<typeof gameStatsFieldsSchema>
export type SocialData = z.infer<typeof socialFieldsSchema>

export type CollectionDocumentData =
    | PostData
    | WorkData
    | ArtData
    | CareerData
    | SkillData
    | GameStatsRecordData
    | SocialData

type PortfolioDataMap = {
    works: WorkData
    arts: ArtData
    careers: CareerData
    skills: SkillData
    gameStats: GameStatsRecordData
    socials: SocialData
}

export interface PortfolioItem<TName extends PortfolioCollectionName = PortfolioCollectionName> {
    id: string
    data: PortfolioDataMap[TName]
}

export interface PortfolioCollectionResponse<
    TName extends PortfolioCollectionName = PortfolioCollectionName,
> {
    items: Array<PortfolioItem<TName>>
    total: number
}

export interface HomePortfolioResponse {
    arts: Array<PortfolioItem<'arts'>>
    socials: Array<PortfolioItem<'socials'>>
    careers: Array<PortfolioItem<'careers'>>
    skills: Array<PortfolioItem<'skills'>>
    gameStats: GameStatsPage
    posts: PostCardsPage
}

export interface PostItem {
    id: string
    url: string | null
    data: PostData
    body: string
    publishedAt?: string
    updatedAt?: string
}

export interface PostRenderedDocument {
    nodes: Array<Node>
    frontmatter: Record<string, never>
    meta: {
        title?: string
        description?: string
        issues?: Array<string>
        issueRules?: Record<string, string>
        readingTime?: {
            words: number
            minutes: number
        }
    }
}

export type PostCard = Omit<PostData, 'generateSlugOnPublish'> & {
    id: string
    url: string | null
    date: string | null
    excerpt: PostRenderedDocument
}

export interface PostCardsPage {
    items: Array<PostCard>
    total: number
    games?: Record<string, GameMentionData>
}

export interface PostDetailResponse {
    id: string
    url: string | null
    data: Omit<PostData, 'generateSlugOnPublish'>
    body: string
    document: PostRenderedDocument
    games: Record<string, GameMentionData>
    description?: string
    publishedAt?: string
    updatedAt?: string
}
