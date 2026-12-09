<script setup lang="ts">
const { slug } = defineProps<{ slug: string }>()

const previewGames = inject(postPreviewGamesKey, null)
const injectedGames = inject(postGameMentionsKey, null)
const providedGame = computed(() => {
    const games = injectedGames?.value
    return games && Object.hasOwn(games, slug) ? games[slug] : undefined
})
const needsFetch = computed(() => !previewGames && !providedGame.value)
const published = await useFetch<GameMentionData | null>(
    () => `/api/posts/game-mentions/${encodeURIComponent(slug)}`,
    {
        immediate: needsFetch.value,
        watch: false,
    },
)

watch([() => slug, needsFetch], ([, shouldFetch]) => {
    if (shouldFetch) void published.execute()
})

const game = computed(() => {
    if (previewGames) return null
    return providedGame.value ?? published.data.value
})
const gameImageSrc = computed(() => mediaUrl(game.value?.icon) || game.value?.cover || undefined)
const previewGame = computed(() => previewGames?.get(slug))
const previewImageSrc = computed(
    () => mediaUrl(previewGame.value?.icon) || previewGame.value?.cover || undefined,
)
</script>

<template>
    <NuxtLink
        v-if="game"
        :to="`/posts?game=${encodeURIComponent(game.slug)}`"
        class="bg-muted hover:bg-accented inline-flex max-w-full items-baseline gap-[0.2em] rounded-md pr-[0.55rem] pl-[0.4rem] align-baseline leading-[inherit] no-underline transition"
    >
        <img
            v-if="gameImageSrc"
            :src="gameImageSrc"
            alt=""
            class="relative top-[0.135em] inline-block size-[1em] shrink-0 rounded-sm object-cover"
        />
        <span>{{ game.name }}</span>
    </NuxtLink>

    <span v-else class="bg-muted inline-flex max-w-full items-baseline gap-1 rounded-md px-2">
        <img
            v-if="previewImageSrc"
            :src="previewImageSrc"
            alt=""
            class="relative top-[0.13em] inline-block size-[1em] shrink-0 rounded-sm object-cover"
        />
        {{ previewGame?.name ?? slug }}
    </span>
</template>
