<script setup lang="ts">
const route = useRoute()
const router = useRouter()

const gameSlug = computed(() => {
    const raw = Array.isArray(route.query.game) ? route.query.game[0] : route.query.game
    const trimmed = typeof raw === 'string' ? raw.trim() : ''
    return trimmed || undefined
})

const parsePageQuery = (value: unknown) => {
    const raw = Array.isArray(value) ? value[0] : value
    const parsed = Number.parseInt(typeof raw === 'string' ? raw : '', 10)
    return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1
}

const page = computed({
    get: () => parsePageQuery(route.query.page),
    set: (next: number) => {
        const normalized = Number.isFinite(next) && next >= 1 ? Math.floor(next) : 1
        const query = { ...route.query }
        if (normalized <= 1) delete query.page
        else query.page = String(normalized)
        void router.push({ query })
    },
})

const { data, error } = await useFetch<PostCardsPage>('/api/posts/cards', {
    query: computed(() => ({
        game: gameSlug.value,
        limit: 20,
        offset: (page.value - 1) * 20,
    })),
})
if (error.value) throw error.value

provide(
    postGameMentionsKey,
    computed(() => data.value?.games ?? {}),
)

const filtered = computed(() => data.value?.items ?? [])

useSeoMeta({ title: 'Posts', description: 'Blog posts by Liry24.' })
defineOgImage('Public.takumi', { title: 'Posts' })
</script>

<template>
    <div class="mx-auto w-full max-w-6xl">
        <div v-if="gameSlug" class="mb-4 flex items-center gap-2">
            <GameMention :key="gameSlug" :slug="gameSlug" />
            <UButton to="/posts" label="All posts" variant="ghost" />
        </div>
        <p v-if="!filtered.length" class="text-muted py-8 text-center">No posts found.</p>
        <PostCardGrid
            v-else
            :posts="filtered"
            :share-first-cards="page === 1 && gameSlug === undefined"
        />
        <UPagination
            v-if="data && data.total > 20"
            v-model:page="page"
            :total="data.total"
            :items-per-page="20"
            aria-label="Post pages"
            class="mt-6"
        />
    </div>
</template>
