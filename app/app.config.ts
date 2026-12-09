export default defineAppConfig({
    app: {
        urls: {
            avatio: {
                name: 'Avatio',
                category: 'website',
                url: 'https://avatio.me',
                description: 'VR-SNS avatar setups sharing platform.',
            },
            liriaGraphics: {
                name: 'LiriaGraphics',
                category: 'website',
                url: 'https://eicosapenta.booth.pm',
                description: 'Digital assets store for VRChat avatars. Available on BOOTH.',
            },
            presocial: {
                name: 'Presocial',
                category: 'website',
                url: 'https://presocial.liria.me',
            },
            polarbearlab: {
                name: 'polarbearlab.com',
                category: 'website',
                url: 'https://polarbearlab.com',
            },
            liria: {
                name: 'liria.me',
                category: 'website',
                url: 'https://liria.me',
            },
        },
    },
    ui: {
        prose: {
            h2: {
                slots: {
                    base: 'tracking-tighter',
                },
            },
            h3: {
                slots: {
                    base: 'tracking-tight',
                },
            },
            p: {
                base: 'text-base text-toned leading-6.5',
            },
            // Comark leaves a one-paragraph quote's text directly in the blockquote,
            // without the `p` that gives Nuxt UI's prose blockquote its spacing.
            blockquote: {
                base: 'my-5 text-base text-toned leading-6.5',
            },
        },
        colors: {
            neutral: 'zinc',
        },
        formField: {
            slots: {
                error: 'text-red-700 dark:text-red-400',
            },
            variants: {
                required: {
                    true: {
                        label: "after:content-['*'/''] after:ms-0.5 after:text-red-700 dark:after:text-red-400",
                    },
                },
            },
        },
        accordion: {
            slots: {
                item: 'md:py-2',
            },
        },
        dashboardNavbar: {
            slots: {
                root: 'max-lg:h-auto max-lg:min-h-(--ui-header-height) max-lg:flex-wrap max-lg:py-2',
                right: 'max-lg:max-w-full max-lg:flex-wrap',
                toggle: 'shrink-0',
            },
        },
        alert: {
            compoundVariants: [
                {
                    color: 'error',
                    variant: 'subtle',
                    class: { title: 'text-red-700 dark:text-red-400' },
                },
                {
                    color: 'warning',
                    variant: 'subtle',
                    class: { title: 'text-amber-800 dark:text-amber-300' },
                },
            ],
        },
        badge: {
            compoundVariants: [
                {
                    color: 'success',
                    variant: ['subtle', 'soft'],
                    class: 'text-green-800 dark:text-green-300',
                },
                {
                    color: 'warning',
                    variant: ['subtle', 'soft'],
                    class: 'text-amber-800 dark:text-amber-300',
                },
                {
                    color: 'info',
                    variant: ['subtle', 'soft'],
                    class: 'text-blue-800 dark:text-blue-300',
                },
                {
                    color: 'error',
                    variant: ['subtle', 'soft'],
                    class: 'text-red-700 dark:text-red-400',
                },
            ],
        },
        button: {
            compoundVariants: [
                {
                    color: 'error',
                    variant: ['ghost', 'subtle', 'soft'],
                    class: 'text-red-700 dark:text-red-400',
                },
                {
                    color: 'warning',
                    variant: ['ghost', 'subtle', 'soft'],
                    class: 'text-amber-800 dark:text-amber-300',
                },
            ],
        },
        dashboardPanel: {
            slots: {
                root: 'lg:not-last:border-0',
                body: 'p-0 sm:p-0',
            },
        },
    },
})
