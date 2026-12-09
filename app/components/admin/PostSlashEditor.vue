<script setup lang="ts">
import type {
    TokenCodec,
    TokenInsert,
    TriggerDefinition,
    TriggerItemsLoader,
    TriggerMenuSelectDetails,
} from '@liry24/ui'
import {
    applyMarkdownSlashCommand,
    createMarkdownSlashCommands,
    markdownDirectTriggers,
} from '@liry24/ui/markdown'

const props = defineProps<{
    games: ReadonlyMap<string, GameSearchResult>
    placeholder: string
    multiline?: boolean
    disabled?: boolean
    required?: boolean
}>()

const model = defineModel<string>({ required: true })
const emit = defineEmits<{
    game: [game: GameSearchResult]
}>()

const codec: TokenCodec = {
    parse: (text) => postEditorTokens(text, Boolean(props.multiline), props.games),
    format: (token) => formatGameMention(token.value),
}

const searchWarning = ref('')
const searchSource = ref<GameSearchSource>()
const candidates = new Map<string, GameSearchResult>()

const tokenImageSrc = (slug: string) => {
    const game = props.games.get(slug)
    return mediaUrl(game?.icon) || game?.cover || undefined
}

const findGames: TriggerItemsLoader = async (query, { signal }) => {
    searchWarning.value = ''
    searchSource.value = undefined
    try {
        const result = await $fetch('/api/admin/games', {
            query: { q: query.trim().slice(0, 100) },
            signal,
        })
        signal.throwIfAborted()
        searchWarning.value = result.warning
        searchSource.value = result.source
        const items = result.games.map((game) => {
            const value = `game:${game.igdbId}`
            candidates.delete(value)
            candidates.set(value, game)
            return { value, label: game.name }
        })
        while (candidates.size > 200) {
            const oldest = candidates.keys().next().value
            if (oldest === undefined) break
            candidates.delete(oldest)
        }
        return items.slice(0, 12)
    } catch (error) {
        if (signal.aborted) throw error

        searchWarning.value = 'Game search is unavailable.'
        return []
    }
}

const gameCommand = {
    value: 'game',
    label: 'game',
    arguments: [
        {
            name: 'game',
            hint: '<name, slug or IGDB ID>',
            required: true,
            items: findGames,
            allowCustomValue: false,
        },
    ],
}
const markdownCommands = createMarkdownSlashCommands({ includeMore: true })
const comarkCommands = [
    { value: 'callout', label: 'callout' },
    { value: 'tabs', label: 'tabs' },
    { value: 'steps', label: 'steps' },
    { value: 'card', label: 'card' },
    { value: 'details', label: 'details' },
    { value: 'file-tree', label: 'file-tree' },
    { value: 'mermaid', label: 'mermaid' },
]
const comarkSnippets = new Map<string, string>([
    ['callout', '> [!NOTE]\n> Note text\n\n'],
    [
        'tabs',
        '::tabs\n:::tabs-item{label="Tab 1"}\nContent\n:::\n:::tabs-item{label="Tab 2"}\nContent\n:::\n::\n\n',
    ],
    ['steps', '::steps\n### Step 1\nDetails\n\n### Step 2\nDetails\n::\n\n'],
    ['card', '::card{title="Card title"}\nCard content\n::\n\n'],
    ['details', '::details{summary="More details"}\nDetails content\n::\n\n'],
    ['file-tree', '::file-tree\n```\nsrc/\n  index.ts\n```\n::\n\n'],
    ['mermaid', '```mermaid\nflowchart LR\n    A[Start] --> B[Done]\n```\n\n'],
])

const triggers = computed<Array<TriggerDefinition>>(() => [
    {
        char: '/game ',
        items: findGames,
        type: 'game',
        spaces: true,
        maxLength: 100,
        pattern: /[^\s]/u,
        insert: (item) => gameToken(item.value),
    },
    ...(props.multiline ? markdownDirectTriggers : []),
    {
        char: '/',
        type: 'game',
        items: props.multiline
            ? [gameCommand, ...markdownCommands, ...comarkCommands]
            : [gameCommand],
        insert: (item, details) => gameToken(details.arguments.game ?? item.value),
    },
])

const gameToken = (key: string): TokenInsert => {
    const game = candidates.get(key)
    return { type: 'game', value: game?.slug ?? '', label: game?.name ?? '' }
}

const menuMessage = (trigger: string | null, argument: string | null) => {
    if (trigger !== '/game ' && argument !== 'game') return ''
    if (searchWarning.value) return searchWarning.value
    return searchSource.value === 'emulator' ? 'Local IGDB emulator active.' : ''
}

const select = (value: string, details: TriggerMenuSelectDetails, precedingLine: string) => {
    const gameKey = details.arguments.game ?? (details.trigger === '/game ' ? value : '')
    if (gameKey) {
        const game = candidates.get(gameKey)
        if (!game) {
            details.preventDefault()
            return
        }
        emit('game', game)
        details.insert(gameToken(gameKey))
        return
    }

    if (details.trigger === '/') {
        const snippet = comarkSnippets.get(value)
        if (snippet) {
            const blockStart = precedingLine.trim() ? '\n\n' : ''
            details.insert(`${blockStart}${snippet}`)
            return
        }
    }

    if (!applyMarkdownSlashCommand(value, details, precedingLine)) details.preventDefault()
}
</script>

<template>
    <div class="grid min-w-0 gap-1">
        <UiSlashEditor
            v-model="model"
            :codec="codec"
            :triggers="triggers"
            :placeholder="placeholder"
            :multiline="multiline"
            :disabled="disabled"
            :required="required"
            :menu-message="menuMessage"
            :on-select="select"
        >
            <template #token="{ token }">
                <img
                    v-if="tokenImageSrc(token.value)"
                    :src="tokenImageSrc(token.value)"
                    alt=""
                    class="size-4 shrink-0 rounded-sm object-cover"
                />
                {{ games.get(token.value)?.name ?? token.label }}
            </template>
        </UiSlashEditor>
    </div>
</template>
