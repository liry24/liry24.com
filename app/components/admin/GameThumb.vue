<script setup lang="ts">
const {
    icon,
    cover,
    size = 'lg',
    lazy = true,
} = defineProps<{
    icon?: MediaReference | null
    cover?: string | null
    size?: 'xs' | 'sm' | 'md' | 'lg'
    lazy?: boolean
}>()

const sizeClasses: Record<'xs' | 'sm' | 'md' | 'lg', { box: string; icon: string }> = {
    xs: { box: 'size-6', icon: 'size-3.5' },
    sm: { box: 'size-7', icon: 'size-4' },
    md: { box: 'size-8', icon: 'size-4' },
    lg: { box: 'size-9', icon: 'size-5' },
}

const failedSrc = ref<string>()
const src = computed(() => mediaUrl(icon ?? undefined) || cover || undefined)
const visibleSrc = computed(() =>
    src.value && src.value !== failedSrc.value ? src.value : undefined,
)
</script>

<template>
    <img
        v-if="visibleSrc"
        :src="visibleSrc"
        alt=""
        :loading="lazy ? 'lazy' : undefined"
        :decoding="lazy ? 'async' : undefined"
        :class="[sizeClasses[size].box, 'shrink-0 rounded object-cover']"
        @error="failedSrc = visibleSrc"
    />
    <span
        v-else
        :class="[
            sizeClasses[size].box,
            'bg-elevated text-muted flex shrink-0 items-center justify-center rounded',
        ]"
        aria-hidden="true"
    >
        <Icon name="mingcute:game-2-fill" :class="sizeClasses[size].icon" />
    </span>
</template>
