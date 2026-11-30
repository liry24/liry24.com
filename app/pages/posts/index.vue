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
    <div v-if="route.query.game" class="mb-4 flex items-center gap-2">
        <GameMention :key="String(route.query.game)" :slug="String(route.query.game)" /><UButton
            to="/posts"
            label="All posts"
            variant="ghost"
        />
    </div>
    <p v-if="!filtered.length" class="text-muted py-8 text-center">No posts found.</p>
    <UPage v-else :ui="{ center: 'sm:mx-4 grid grid-cols-1 gap-6 lg:grid-cols-2' }">
        <span id="post-link-purpose" hidden>(article)</span>
        <article
            v-for="post in filtered"
            :key="post.slug"
            class="post-card hover:bg-muted pointer-events-none relative isolate flex flex-col justify-between gap-2 rounded-xl p-5 transition-colors motion-reduce:transition-none"
        >
            <NuxtLink
                :to="`/posts/${post.slug}`"
                :aria-labelledby="`post-title-${post.slug} post-link-purpose`"
                class="absolute inset-0 -z-10 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2"
            />
            <h2 class="text-2xl font-bold">
                <span
                    aria-hidden="true"
                    class="before:text-dimmed before:font-mono before:-tracking-widest before:content-['//_']"
                />
                <span :id="`post-title-${post.slug}`"><PostTitle :title="post.title" /></span>
            </h2>

            <MarkdownDocument
                v-if="post.excerpt.nodes.length"
                :value="post.excerpt"
                class="line-clamp-3 text-sm wrap-break-word *:first:mt-0 *:last:mb-0"
            />

            <div class="flex flex-wrap items-center gap-2">
                <NuxtTime
                    v-if="post.date"
                    :datetime="post.date"
                    date-style="short"
                    time-style="short"
                    class="text-muted font-mono text-sm"
                />
                <UBadge
                    v-for="(tag, tagIndex) in post.tags"
                    :key="`tag-${tagIndex}`"
                    :label="tag"
                    icon="mingcute:hashtag-line"
                    variant="soft"
                />
            </div>
        </article>
    </UPage>
    <UPagination
        v-if="data && data.total > 20"
        v-model:page="page"
        :total="data.total"
        :items-per-page="20"
        aria-label="Post pages"
        class="mt-6"
    />
</template>

<style scoped>
.post-card :deep(:is(a[href], button, input, summary)) {
    pointer-events: auto;
}
</style>
