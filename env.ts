import { igdbEnv } from '@liry24/igdb/vitehub'
import { env } from 'vite-hub/env'

const synthetic = process.env.LIRY24_TEST_LOCAL === 'true' || process.env.APP_ENV === 'test'

export const serverEnv = {
    APP_ENV: env({ optional: true }),
    VITEHUB_PUBLIC_URL: env({ optional: true }),
    LIRY24_POST_PUBLISH_AI: env({ optional: true }),
    BETTER_AUTH_SECRET: env({ secret: true }),
    POCKET_ID_CLIENT_ID: env(synthetic ? { optional: true } : {}),
    POCKET_ID_CLIENT_SECRET: env(synthetic ? { secret: true, optional: true } : { secret: true }),
    POCKET_ID_ISSUER: env({ default: 'https://sso.liry24.com' }),
    POCKET_ID_ADMIN_EMAIL: env({ optional: true }),
    POCKET_ID_ADMIN_SUB: env({ optional: true }),
    // Reads IGDB_CLIENT_ID and IGDB_CLIENT_SECRET. The emulator switch stays out of
    // Server Env; server/utils/igdb.ts gates it to non-production runtimes.
    igdb: igdbEnv({ emulator: false }),
    GOOGLE_GENERATIVE_AI_API_KEY: env({ secret: true, optional: true }),
    VITEHUB_CONTENT_KEY: env({ secret: true, optional: true }),
}

export const developmentServerEnv = {
    ...serverEnv,
    BETTER_AUTH_SECRET: env({ secret: true, optional: true }),
    POCKET_ID_CLIENT_ID: env({ optional: true }),
    POCKET_ID_CLIENT_SECRET: env({ secret: true, optional: true }),
}
