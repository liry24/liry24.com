<script setup lang="ts">
const route = useRoute()
const page = ref(1)

const { data, error } = await useFetch<PostCardsPage>('/api/posts/cards', {
    query: computed(() => ({
        game: typeof route.query.game === 'string' ? route.query.game : undefined,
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

watch(
    () => route.query.game,
    () => {
        page.value = 1
    },
)

useSeoMeta({ title: 'Posts', description: 'Blog posts by Liry24.' })
defineOgImage('Home.takumi', { title: 'Liry24', subpath: 'posts' }, { width: 1200, height: 630 })
</script>

<template>
    <div class="mx-auto w-full max-w-6xl">
        <div v-if="route.query.game" class="mb-4 flex items-center gap-2">
            <GameMention :key="String(route.query.game)" :slug="String(route.query.game)" />
            <UButton to="/posts" label="All posts" variant="ghost" />
        </div>
        <p v-if="!filtered.length" class="text-muted py-8 text-center">No posts found.</p>
        <PostCardGrid
            v-else
            :posts="filtered"
            :share-first-cards="page === 1 && route.query.game === undefined"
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
