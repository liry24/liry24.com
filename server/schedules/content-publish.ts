import { defineSchedule } from 'vite-hub/schedule'

import content from '#server/content'

export default defineSchedule({
    cron: '*/5 * * * *',
    manual: true,
    run: async () => await content.publishDue(),
})
