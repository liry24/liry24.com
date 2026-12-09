const localDateTimePattern =
    /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?$/u

export const toLocalDatetimeInput = (iso: string | undefined): string => {
    if (!iso) return ''

    const ms = Date.parse(iso)
    if (Number.isNaN(ms)) return ''

    const offset = new Date(ms).getTimezoneOffset() * 60 * 1000
    return new Date(ms - offset).toISOString().slice(0, 16)
}

export const toIsoFromLocalInput = (local: string): string | undefined => {
    const trimmed = local.trim()
    if (!trimmed) return undefined

    const match = localDateTimePattern.exec(trimmed)
    if (match) {
        const year = Number(match[1])
        const month = Number(match[2])
        const day = Number(match[3])
        const hour = match[4] ? Number(match[4]) : 0
        const minute = match[5] ? Number(match[5]) : 0
        const second = match[6] ? Number(match[6]) : 0
        const millisecond = match[7] ? Number(match[7].padEnd(3, '0')) : 0
        const parsed = new Date(year, month - 1, day, hour, minute, second, millisecond)
        if (
            Number.isNaN(parsed.getTime()) ||
            parsed.getFullYear() !== year ||
            parsed.getMonth() !== month - 1 ||
            parsed.getDate() !== day
        )
            return undefined
        return parsed.toISOString()
    }

    const parsed = new Date(trimmed)
    if (Number.isNaN(parsed.getTime())) return undefined

    return parsed.toISOString()
}

export const defaultScheduleLocalInput = (): string =>
    toLocalDatetimeInput(new Date(Date.now() + 3_600_000).toISOString())
