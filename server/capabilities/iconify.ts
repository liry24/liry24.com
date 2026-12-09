import { log } from 'evlog'
import { defineCapability } from 'vite-hub/agent'
import { z } from 'zod'

import { searchIconify } from '../../shared/utils/iconify.js'

const iconifyCacheTtlMs = 5 * 60_000
const iconifyCacheMaxEntries = 128
const iconifyCache = new Map<string, { icons: Array<string>; expiresAt: number }>()

function readCachedIcons(key: string): Array<string> | undefined {
    const entry = iconifyCache.get(key)
    if (!entry) return undefined
    if (entry.expiresAt <= Date.now()) {
        iconifyCache.delete(key)
        return undefined
    }
    return entry.icons
}

function writeCachedIcons(key: string, icons: Array<string>) {
    if (iconifyCache.has(key)) iconifyCache.delete(key)
    else if (iconifyCache.size >= iconifyCacheMaxEntries) {
        const oldestKey = iconifyCache.keys().next().value
        if (oldestKey !== undefined) iconifyCache.delete(oldestKey)
    }
    iconifyCache.set(key, { icons, expiresAt: Date.now() + iconifyCacheTtlMs })
}

export function clearIconifyCapabilityCache() {
    iconifyCache.clear()
}

const searchInput = z.object({
    query: z.string().trim().min(2).max(80).describe('A short English keyword or brand name.'),
    prefix: z
        .string()
        .regex(/^[a-z0-9-]{1,40}$/u)
        .optional()
        .describe('Optional Iconify set, such as simple-icons for brand marks.'),
})

export const iconify = defineCapability({
    id: 'iconify',
    tools: {
        searchIcons: {
            name: 'searchIcons',
            title: 'Searched Iconify',
            icon: 'i-lucide-search',
            description: 'Find valid Iconify icon IDs for a work, skill, or social link.',
            inputSchema: searchInput,
            async execute(
                { query, prefix }: z.infer<typeof searchInput>,
                context?: {
                    abortSignal?: AbortSignal
                },
            ) {
                const normalizedQuery = query.toLowerCase()
                const cacheKey = `${prefix ?? ''}\0${normalizedQuery}`
                const cached = readCachedIcons(cacheKey)
                if (cached) return { icons: cached }

                const timeout = AbortSignal.timeout(4000)
                const signal = context?.abortSignal
                    ? AbortSignal.any([context.abortSignal, timeout])
                    : timeout
                try {
                    const icons = (await searchIconify(normalizedQuery, signal, prefix, 16)).slice(
                        0,
                        12,
                    )
                    writeCachedIcons(cacheKey, icons)
                    return { icons }
                } catch (error) {
                    context?.abortSignal?.throwIfAborted()
                    log.warn({
                        event: 'assistant.iconify.search_failed',
                        query: normalizedQuery,
                        prefix,
                        error,
                    })
                    return { error: 'Iconify search is temporarily unavailable.' }
                }
            },
        },
    },
})
