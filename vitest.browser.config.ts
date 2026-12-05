import { resolve } from 'node:path'

import { addComponent } from '@nuxt/kit'
import { defineVitestProject } from '@nuxt/test-utils/config'
import { playwright } from 'vite-plus/test/browser-playwright'
import { defineConfig } from 'vitest/config'

const root = import.meta.dirname

export default defineConfig({
    envDir: false,
    test: {
        attachmentsDir: resolve(root, '.tmp/browser-components'),
        projects: [
            await defineVitestProject({
                root,
                test: {
                    name: 'browser-components',
                    include: ['tests/browser/**/*.test.ts'],
                    setupFiles: ['@nuxt/test-utils/browser'],
                    environmentOptions: {
                        nuxt: {
                            rootDir: resolve(root, 'tests/fixtures/runtime'),
                            overrides: {
                                buildDir: resolve(root, '.tmp/nuxt-browser'),
                                modules: [
                                    '@nuxt/ui',
                                    '@liry24/ui/nuxt',
                                    '@comark/vue',
                                    () => {
                                        addComponent({
                                            name: 'AdminEntryText',
                                            filePath: resolve(
                                                root,
                                                'app/components/admin/entry/EntryText.vue',
                                            ),
                                        })
                                    },
                                ],
                                ui: { fonts: false, colorMode: false },
                                icon: {
                                    clientBundle: {
                                        icons: [
                                            'lucide:arrow-down',
                                            'lucide:arrow-up',
                                            'lucide:chevron-down',
                                            'lucide:grip-vertical',
                                            'lucide:x',
                                        ],
                                    },
                                },
                            },
                        },
                    },
                    browser: {
                        enabled: true,
                        headless: true,
                        provider: playwright(),
                        instances: [{ browser: 'chromium' }],
                    },
                },
            }),
        ],
    },
})
