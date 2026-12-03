<template>
    <UApp>
        <NuxtRouteAnnouncer />
        <NuxtLoadingIndicator />
        <NuxtLayout>
            <NuxtPage />
        </NuxtLayout>
    </UApp>
</template>

<style>
.page-enter-active,
.page-leave-active {
    transition: opacity 200ms cubic-bezier(0.22, 1, 0.36, 1);
}

.page-enter-from,
.page-leave-to {
    opacity: 0;
}

:root:active-view-transition-type(post-cards)::view-transition-group(*) {
    animation-duration: 360ms;
    animation-timing-function: cubic-bezier(0.22, 1, 0.36, 1);
}

:root:active-view-transition-type(post-cards)::view-transition-group(root) {
    animation-duration: 200ms;
}

@media (prefers-reduced-motion: reduce) {
    .page-enter-active,
    .page-leave-active {
        transition: none;
    }
}
</style>
