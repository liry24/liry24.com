<script setup lang="ts">
import { withoutProtocol } from 'ufo'

import { LazyGameStatsViewer, LazyStacksModal } from '#components'

const route = useRoute()
const appConfig = useAppConfig()
const { app } = appConfig
const overlay = useOverlay()

const modalStacks = overlay.create(LazyStacksModal)
const modalGameStats = overlay.create(LazyGameStatsViewer)

const { arts, socials, careers, skills, posts, statGames, findStatGameBySlug } =
    await useHomePortfolio()

const featuredProjects = [app.urls.avatio, app.urls.liriaGraphics]
const secondaryProjects = [app.urls.presocial, app.urls.polarbearlab, app.urls.liria]

useKeyCommand(modalStacks.open)

onMounted(() => {
    const slug = typeof route.query.game === 'string' ? route.query.game : undefined
    const matched = findStatGameBySlug(slug)
    if (matched) modalGameStats.open({ game: matched.data, periods: matched.periods })
})

useHead({ titleTemplate: null })
useSeoMeta({ title: 'Liry24', description: 'Personal website of Liry24.' })
defineOgImage('Home.takumi', { title: 'Liry24' }, { width: 1200, height: 630 })
</script>

<template>
    <div class="flex w-full flex-col gap-12 lg:gap-0">
        <HomeArtShowcase v-if="arts.length" :arts="arts" />

        <div
            class="flex w-full flex-col gap-14 sm:gap-16 lg:gap-20"
            :class="arts.length ? 'lg:w-1/2' : 'max-w-4xl'"
        >
            <Motion
                v-if="socials.length"
                as="nav"
                aria-label="Social links"
                :initial="{ opacity: 0, y: 8 }"
                :animate="{ opacity: 1, y: 0 }"
                :transition="{ delay: 0.08 }"
            >
                <ul class="flex flex-wrap items-center justify-start gap-1.5 sm:gap-2">
                    <li v-for="social in socials" :key="social.id">
                        <UButton
                            :to="social.data.href"
                            target="_blank"
                            rel="noopener noreferrer"
                            :icon="social.data.icon"
                            :label="social.data.label"
                            color="neutral"
                            variant="ghost"
                            class="text-toned gap-2"
                        />
                    </li>
                </ul>
            </Motion>

            <Motion
                v-if="posts.length"
                as="section"
                aria-labelledby="home-posts-heading"
                :initial="route.meta.viewTransition ? false : { opacity: 0, y: 10 }"
                :animate="{ opacity: 1, y: 0 }"
                :transition="{ delay: 0.12 }"
                class="flex flex-col gap-5"
            >
                <div class="flex items-center justify-between gap-4">
                    <h2
                        id="home-posts-heading"
                        class="text-muted before:text-dimmed font-mono text-sm leading-none tracking-wider text-nowrap before:content-['//_']"
                    >
                        Latest Posts
                    </h2>
                    <UButton
                        to="/posts"
                        label="All posts"
                        :trailing-icon="appConfig.ui.icons.arrowRight"
                        variant="link"
                        color="neutral"
                        size="sm"
                        class="p-0 font-mono text-xs"
                    />
                </div>

                <PostCardGrid :posts="posts" heading-level="h3" share-first-cards />
            </Motion>

            <USeparator v-if="posts.length" decorative />

            <Motion
                as="section"
                aria-labelledby="home-projects-heading"
                :initial="{ opacity: 0, y: 10 }"
                :animate="{ opacity: 1, y: 0 }"
                :transition="{ delay: 0.16 }"
                class="flex flex-col gap-8 sm:gap-10"
            >
                <h2
                    id="home-projects-heading"
                    class="text-muted before:text-dimmed font-mono text-sm leading-none tracking-wider text-nowrap before:content-['//_']"
                >
                    Projects
                </h2>

                <ul class="flex flex-col gap-10 sm:gap-12">
                    <li v-for="project in featuredProjects" :key="project.url" class="min-w-0">
                        <NuxtLink
                            :to="project.url"
                            target="_blank"
                            rel="noopener noreferrer"
                            class="group inline-flex max-w-full flex-col items-start gap-2.5 rounded-lg transition-opacity hover:opacity-75 focus-visible:outline-2 focus-visible:outline-offset-4 motion-reduce:transition-none"
                        >
                            <div class="flex flex-wrap items-baseline gap-x-3.5 gap-y-1">
                                <span
                                    v-if="project.name === 'LiriaGraphics'"
                                    class="text-highlighted font-[Geist] text-3xl leading-none font-bold tracking-tighter sm:text-[2.7rem]"
                                >
                                    Liria<span class="font-thin tracking-[-0.07em]">Graphics</span>
                                </span>
                                <span
                                    v-else
                                    class="text-highlighted font-[Instrument_Serif] text-4xl leading-none sm:text-5xl"
                                >
                                    {{ project.name }}
                                </span>
                                <span
                                    class="text-muted font-mono text-xs font-light tracking-wide break-all sm:text-sm"
                                >
                                    {{ withoutProtocol(project.url) }}
                                </span>
                            </div>

                            <p class="text-toned max-w-prose text-sm leading-relaxed tracking-wide">
                                {{ project.description }}
                            </p>
                        </NuxtLink>
                    </li>
                </ul>

                <ul class="grid grid-cols-1 gap-x-6 gap-y-5 sm:grid-cols-2 xl:grid-cols-3">
                    <li v-for="site in secondaryProjects" :key="site.url" class="min-w-0">
                        <NuxtLink
                            :to="site.url"
                            target="_blank"
                            rel="noopener noreferrer"
                            class="flex min-w-0 flex-col items-start gap-1.5 rounded-lg transition-opacity hover:opacity-75 focus-visible:outline-2 focus-visible:outline-offset-4 motion-reduce:transition-none"
                        >
                            <span
                                class="text-highlighted max-w-full font-[Instrument_Serif] text-2xl leading-tight wrap-break-word sm:text-3xl"
                            >
                                {{ site.name }}
                            </span>
                            <span class="text-muted font-mono text-xs tracking-wide sm:text-sm">
                                {{ site.category }}
                            </span>
                        </NuxtLink>
                    </li>
                </ul>
            </Motion>

            <USeparator v-if="careers.length || skills.length || statGames.length" decorative />

            <Motion
                v-if="careers.length"
                as="section"
                aria-labelledby="home-career-heading"
                :initial="{ opacity: 0, y: 10 }"
                :animate="{ opacity: 1, y: 0 }"
                :transition="{ delay: 0.2 }"
                class="flex flex-col gap-5"
            >
                <h2
                    id="home-career-heading"
                    class="text-muted before:text-dimmed font-mono text-sm leading-none tracking-wider text-nowrap before:content-['//_']"
                >
                    Career
                </h2>
                <ol class="border-default flex flex-col gap-4 border-s ps-4 sm:ps-5">
                    <li
                        v-for="career in careers"
                        :key="career.id"
                        class="flex flex-col items-start gap-1 tracking-wide"
                    >
                        <p class="text-muted font-mono text-xs text-nowrap tabular-nums sm:text-sm">
                            {{ career.data.period }}
                        </p>
                        <p class="text-toned text-sm font-medium sm:text-base">
                            {{ career.data.position }}
                            <span class="text-muted font-normal">at </span>
                            <span class="text-highlighted font-medium">
                                {{ career.data.company }}
                            </span>
                        </p>
                    </li>
                </ol>
            </Motion>

            <Motion
                v-if="skills.length"
                as="section"
                aria-labelledby="home-skills-heading"
                :initial="{ opacity: 0, y: 10 }"
                :animate="{ opacity: 1, y: 0 }"
                :transition="{ delay: 0.24 }"
                class="flex flex-col gap-5"
            >
                <h2
                    id="home-skills-heading"
                    class="text-muted before:text-dimmed font-mono text-sm leading-none tracking-wider text-nowrap before:content-['//_']"
                >
                    Skills
                </h2>
                <ul class="flex flex-wrap items-center gap-3.5">
                    <li v-for="skill in skills" :key="skill.id" class="flex items-center">
                        <UTooltip :text="skill.data.name" :delay-duration="200">
                            <span class="inline-flex size-8 items-center justify-center">
                                <Icon
                                    :name="skill.data.icon"
                                    size="24"
                                    aria-hidden="true"
                                    class="text-toned"
                                />
                                <span class="sr-only">{{ skill.data.name }}</span>
                            </span>
                        </UTooltip>
                    </li>
                </ul>
            </Motion>

            <Motion
                v-if="statGames.length"
                as="section"
                aria-labelledby="home-game-stats-heading"
                :initial="{ opacity: 0, y: 10 }"
                :animate="{ opacity: 1, y: 0 }"
                :transition="{ delay: 0.28 }"
                class="flex flex-col gap-5"
            >
                <h2
                    id="home-game-stats-heading"
                    class="text-muted before:text-dimmed font-mono text-sm leading-none tracking-wider text-nowrap before:content-['//_']"
                >
                    Game Stats
                </h2>

                <div class="flex flex-wrap items-center gap-2">
                    <GameStats
                        v-for="game in statGames"
                        :key="game.id"
                        :game="game.data"
                        :periods="game.periods"
                    />
                </div>
            </Motion>
        </div>
    </div>
</template>
