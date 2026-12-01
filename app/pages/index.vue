<script setup lang="ts">
import { withoutProtocol } from 'ufo'

import { LazyGameStatsViewer, LazyStacksModal } from '#components'

const route = useRoute()
const appConfig = useAppConfig()
const { app } = appConfig
const overlay = useOverlay()

const modalStacks = overlay.create(LazyStacksModal)
const modalGameStats = overlay.create(LazyGameStatsViewer)

const arts = usePortfolioData('arts')
const socials = usePortfolioData('socials')
const careers = usePortfolioData('careers')
const skills = usePortfolioData('skills')
const gameStats = useFetch('/api/portfolio/gameStats')
const posts = useFetch<PostCardsPage>('/api/posts/cards', { query: { limit: 4 } })
await Promise.all([arts, socials, careers, skills, gameStats, posts])
provide(
    postGameMentionsKey,
    computed(() => posts.data.value?.games ?? {}),
)

const data = computed(() => ({
    arts: arts.data.value || [],
    socials: socials.data.value?.map((entry) => entry.data) || [],
    careers: careers.data.value?.map((entry) => entry.data) || [],
    skills: skills.data.value || [],
    posts: posts.data.value?.items ?? [],
}))

const statGames = computed(() =>
    (gameStats.data.value?.games ?? []).map((game) => ({
        ...game,
        periods: (gameStats.data.value?.items ?? [])
            .filter((period) => period.data.game === game.id)
            .map((period) => period.data),
    })),
)

useKeyCommand(modalStacks.open)

onMounted(() => {
    const slug = typeof route.query.game === 'string' ? route.query.game : undefined
    const matched = slug ? statGames.value.find((entry) => entry.data.slug === slug) : undefined
    if (matched) modalGameStats.open({ game: matched.data, periods: matched.periods })
})

useHead({ titleTemplate: null })
useSeoMeta({ title: 'Liry24', description: 'Personal website of Liry24.' })
defineOgImage('Home.takumi', { title: 'Liry24' }, { width: 1200, height: 630 })
</script>

<template>
    <div v-if="data" class="flex flex-col items-start gap-24">
        <div
            class="group relative z-1 h-156 w-full overflow-hidden object-cover p-8 pl-0 lg:fixed lg:inset-y-0 lg:right-0 lg:h-full lg:max-w-[43dvw]"
        >
            <div class="size-full overflow-hidden rounded-2xl object-cover">
                <NuxtImg
                    src="https://images.liry24.com/telephones-PH-mY6.png"
                    class="size-full scale-102 transition-transform group-hover:scale-100"
                />
            </div>
            <span
                class="absolute right-6 bottom-6 font-[Instrument_Serif] text-2xl tracking-tighter opacity-0 shadow-xl transition-opacity [text-box:trim-both_cap_alphabetic] group-hover:opacity-100"
            >
                Art Name
            </span>
        </div>

        <div class="flex w-full flex-col items-start gap-24 lg:max-w-[50dvw]">
            <Motion
                v-if="data.socials.length"
                :initial="{ opacity: 0, y: 8 }"
                :animate="{ opacity: 1, y: 0 }"
                :transition="{ delay: 0.1 }"
            >
                <div
                    class="mx-auto flex max-w-2xl flex-wrap items-center justify-center gap-1.5 sm:gap-2"
                >
                    <UButton
                        v-for="(social, index) in data.socials"
                        :key="`social-${index}`"
                        :to="social.href"
                        target="_blank"
                        :icon="social.icon"
                        :label="social.label"
                        color="neutral"
                        variant="ghost"
                        class="text-toned gap-2"
                    />
                </div>
            </Motion>

            <Motion
                as="section"
                :initial="{ opacity: 0, y: 10 }"
                :animate="{ opacity: 1, y: 0 }"
                :transition="{ delay: 0.15 }"
                class="flex w-full max-w-6xl flex-col gap-5 self-center"
            >
                <div class="flex items-center justify-between gap-4">
                    <h2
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

                <PostCardGrid :posts="data.posts" />
            </Motion>

            <USeparator decorative />

            <Motion
                as="section"
                :initial="{ opacity: 0, y: 10 }"
                :animate="{ opacity: 1, y: 0 }"
                :transition="{ delay: 0.2 }"
                class="flex w-full flex-col items-start gap-24"
            >
                <NuxtLink
                    :to="app.urls.avatio.url"
                    target="_blank"
                    class="mx-3 flex flex-col items-start gap-3 transition-opacity hover:opacity-70"
                >
                    <div class="flex items-baseline gap-3">
                        <span
                            class="text-highlighted font-[Instrument_Serif] text-5xl [text-box:trim-both_cap_alphabetic]"
                        >
                            {{ app.urls.avatio.name }}
                        </span>
                        <p class="text-toned/85 font-mono text-sm font-light tracking-wide">
                            {{ withoutProtocol(app.urls.avatio.url) }}
                        </p>
                    </div>

                    <p class="text-muted text-sm tracking-wide">
                        VR-SNS avatar setups sharing platform.
                    </p>
                </NuxtLink>

                <NuxtLink
                    :to="app.urls.liriaGraphics.url"
                    target="_blank"
                    class="mx-3 flex flex-col items-start gap-3 transition-opacity hover:opacity-70"
                >
                    <div class="flex items-baseline gap-4">
                        <span
                            class="text-highlighted font-[Geist] text-[2.7rem] font-bold tracking-tighter [text-box:trim-both_cap_alphabetic]"
                        >
                            Liria<span class="font-thin tracking-[-0.07em]">Graphics</span>
                        </span>
                        <p class="text-toned/85 font-mono text-sm font-light tracking-wide">
                            {{ withoutProtocol(app.urls.liriaGraphics.url) }}
                        </p>
                    </div>

                    <p class="text-muted text-sm tracking-wide">
                        Digital assets store for VRChat avatars.<br />
                        Available on BOOTH.
                    </p>
                </NuxtLink>

                <div class="mx-3 grid w-full grid-cols-3 gap-2">
                    <NuxtLink
                        :to="app.urls.presocial.url"
                        target="_blank"
                        class="flex flex-col items-start gap-2 transition-opacity hover:opacity-70"
                    >
                        <span
                            class="font-[Instrument_Serif] text-3xl [text-box:trim-both_cap_alphabetic]"
                        >
                            {{ app.urls.presocial.name }}
                        </span>
                        <p class="text-muted font-mono text-sm tracking-wide">
                            {{ app.urls.presocial.category }}
                        </p>
                    </NuxtLink>

                    <NuxtLink
                        :to="app.urls.polarbearlab.url"
                        target="_blank"
                        class="flex flex-col items-start gap-2 transition-opacity hover:opacity-70"
                    >
                        <span
                            class="font-[Instrument_Serif] text-3xl [text-box:trim-both_cap_alphabetic]"
                        >
                            {{ app.urls.polarbearlab.name }}
                        </span>
                        <p class="text-muted font-mono text-sm tracking-wide">
                            {{ app.urls.polarbearlab.category }}
                        </p>
                    </NuxtLink>

                    <NuxtLink
                        :to="app.urls.liria.url"
                        target="_blank"
                        class="flex flex-col items-start gap-2 transition-opacity hover:opacity-70"
                    >
                        <span
                            class="font-[Instrument_Serif] text-3xl [text-box:trim-both_cap_alphabetic]"
                        >
                            {{ app.urls.liria.name }}
                        </span>
                        <p class="text-muted font-mono text-sm tracking-wide">
                            {{ app.urls.liria.category }}
                        </p>
                    </NuxtLink>
                </div>
            </Motion>

            <USeparator decorative />

            <Motion
                v-if="data.careers.length"
                as="section"
                :initial="{ opacity: 0, y: 10 }"
                :animate="{ opacity: 1, y: 0 }"
                :transition="{ delay: 0.25 }"
                class="flex flex-col gap-5"
            >
                <h2
                    class="text-muted before:text-dimmed font-mono text-sm leading-none tracking-wider text-nowrap before:content-['//_']"
                >
                    Career
                </h2>
                <ol class="border-default flex flex-col gap-4 border-s ps-4 sm:ps-5">
                    <li
                        v-for="(career, index) in data.careers"
                        :key="`career-${index}`"
                        class="flex flex-col items-start gap-1 tracking-wide"
                    >
                        <p class="text-muted font-mono text-xs text-nowrap tabular-nums sm:text-sm">
                            {{ career.period }}
                        </p>
                        <p class="text-toned text-sm font-medium sm:text-base">
                            {{ career.position }}
                            <span class="text-muted font-normal">at </span>
                            <span class="text-highlighted font-medium">{{ career.company }}</span>
                        </p>
                    </li>
                </ol>
            </Motion>

            <Motion
                v-if="data.skills.length"
                as="section"
                :initial="{ opacity: 0, y: 10 }"
                :animate="{ opacity: 1, y: 0 }"
                :transition="{ delay: 0.3 }"
                class="flex flex-col gap-5"
            >
                <h2
                    class="text-muted before:text-dimmed font-mono text-sm leading-none tracking-wider text-nowrap before:content-['//_']"
                >
                    Skills
                </h2>
                <ol class="flex gap-4 pl-3">
                    <UTooltip
                        v-for="(skill, index) in data.skills"
                        :key="`skill-${index}`"
                        :text="skill.data.name"
                        :delay-duration="200"
                    >
                        <li class="flex items-center gap-1">
                            <Icon :name="skill.data.icon" size="24" class="text-toned" />
                        </li>
                    </UTooltip>
                </ol>
            </Motion>

            <Motion
                v-if="statGames.length"
                as="section"
                :initial="{ opacity: 0, y: 10 }"
                :animate="{ opacity: 1, y: 0 }"
                :transition="{ delay: 0.35 }"
                class="flex flex-col gap-5"
            >
                <h2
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
