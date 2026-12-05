export function readProcessEnv(key: string): string | undefined {
    const runtimeProcess: unknown = process
    if (typeof runtimeProcess !== 'object' || runtimeProcess === null || !('env' in runtimeProcess))
        return undefined

    const { env } = runtimeProcess
    if (typeof env !== 'object' || env === null) return undefined

    const value: unknown = Object.getOwnPropertyDescriptor(env, key)?.value
    return typeof value === 'string' ? value : undefined
}

/** Local built-Worker and browser tests, which run with synthetic credentials and fake upstreams. */
export function isSyntheticRuntime(): boolean {
    return readProcessEnv('LIRY24_TEST_LOCAL') === 'true' || readProcessEnv('APP_ENV') === 'test'
}
