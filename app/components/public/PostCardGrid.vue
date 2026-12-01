<script setup lang="ts">
const { posts, linkEntireCard } = defineProps<{
    posts: Array<PostCard>
    linkEntireCard?: boolean
}>()
</script>

<template>
    <div class="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-5">
        <span v-if="linkEntireCard" id="post-link-purpose" hidden>(article)</span>

        <article
            v-for="post in posts"
            :key="post.slug"
            class="hover:border-default hover:bg-muted/60 flex h-full flex-col justify-between gap-3 rounded-2xl border border-transparent p-5 transition-[background-color,border-color] duration-200 ease-out motion-reduce:transition-none sm:p-6"
            :class="{ 'post-card pointer-events-none relative isolate': linkEntireCard }"
        >
            <NuxtLink
                v-if="linkEntireCard"
                :to="`/posts/${post.slug}`"
                :aria-labelledby="`post-title-${post.slug} post-link-purpose`"
                class="absolute inset-0 -z-10 rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2"
            />

            <div class="flex flex-col gap-2.5">
                <component
                    :is="linkEntireCard ? 'h2' : 'h3'"
                    :id="linkEntireCard ? `post-title-${post.slug}` : undefined"
                    class="text-highlighted line-clamp-2 text-xl font-bold tracking-tight sm:text-2xl"
                >
                    <PostTitle
                        :title="post.title"
                        :to="linkEntireCard ? undefined : `/posts/${post.slug}`"
                    />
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
                    class="text-muted font-mono text-xs leading-none text-nowrap tabular-nums sm:text-sm"
                />
                <span
                    v-for="(tag, index) in post.tags.filter((tag) => tag !== null)"
                    :key="`tag-${index}`"
                    class="text-muted font-mono text-xs"
                >
                    #{{ tag }}
                </span>
            </div>
        </article>
    </div>
</template>

<style scoped>
.post-card :deep(:is(a[href], button, input, summary)) {
    pointer-events: auto;
}
</style>
