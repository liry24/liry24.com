<script setup lang="ts">
const {
    posts,
    headingLevel = 'h2',
    shareFirstCards = false,
} = defineProps<{
    posts: Array<PostCard>
    headingLevel?: 'h2' | 'h3'
    shareFirstCards?: boolean
}>()

const linkPurposeId = useId()
const postCards = computed(() =>
    posts.map((post) => ({
        post,
        tags: post.tags.filter((tag): tag is string => tag !== null),
    })),
)
</script>

<template>
    <div class="@container">
        <div class="grid grid-cols-1 gap-4 @xl:grid-cols-2 @xl:gap-5">
            <span :id="linkPurposeId" hidden>(article)</span>

            <article
                v-for="({ post, tags }, index) in postCards"
                :key="post.id"
                :data-shared-post-card="shareFirstCards && index < 4 ? '' : undefined"
                :style="
                    shareFirstCards && index < 4
                        ? { '--post-view-transition-name': `post-card-${post.id}` }
                        : undefined
                "
                class="post-card hover:border-default hover:bg-muted/60 pointer-events-none relative isolate flex h-full flex-col justify-between gap-3 rounded-2xl border border-transparent p-5 transition-[background-color,border-color] duration-200 ease-out motion-reduce:transition-none sm:p-6"
            >
                <NuxtLink
                    :to="`/posts/${post.slug}`"
                    :aria-labelledby="`post-title-${post.slug} ${linkPurposeId}`"
                    class="absolute inset-0 -z-10 rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2"
                />

                <div class="flex flex-col gap-2.5">
                    <component
                        :is="headingLevel"
                        :id="`post-title-${post.slug}`"
                        class="text-highlighted line-clamp-2 text-xl font-bold tracking-tight sm:text-2xl"
                    >
                        <PostTitle :title="post.title" />
                    </component>

                    <MarkdownDocument
                        v-if="post.excerpt.nodes.length"
                        :value="post.excerpt"
                        class="text-toned line-clamp-3 text-sm leading-relaxed wrap-break-word *:first:mt-0 *:last:mb-0"
                    />
                </div>

                <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-1">
                    <NuxtTime
                        v-if="post.date"
                        :datetime="post.date"
                        date-style="short"
                        time-style="short"
                        class="text-muted mr-1 font-mono text-xs leading-none text-nowrap tabular-nums"
                    />
                    <span
                        v-for="(tag, tagIndex) in tags"
                        :key="`tag-${tagIndex}`"
                        class="text-muted before:text-muted/70 font-mono text-xs before:mr-0.5 before:content-['#']"
                    >
                        {{ tag }}
                    </span>
                </div>
            </article>
        </div>
    </div>
</template>

<style scoped>
.post-card :deep(:is(a[href], button, input, summary)) {
    pointer-events: auto;
}

:global(:root:active-view-transition-type(post-cards) .post-card[data-shared-post-card]) {
    view-transition-name: var(--post-view-transition-name);
}
</style>
