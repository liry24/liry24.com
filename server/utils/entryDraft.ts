import type { ContentRef, ContentWriteOptions } from 'vite-hub/content'

type EntryKey = 'slug' | 'periodKey'
const maxKeySuffixAttempts = 50

interface DraftEntry<Data> {
    id: string
    data: Data
}

interface DraftCollection<Data> {
    list: (options?: {
        ref?: ContentRef
        revision?: string
        limit?: number
        cursor?: string
    }) => Promise<{
        items: Array<DraftEntry<Data>>
        nextCursor: string | null
        revision?: string | null
    }>
    get: (id: string, options: { ref: 'draft' }) => Promise<{ data: Data; digest: string } | null>
    save: (
        id: string,
        input: { data: NoInfer<Data>; body?: string },
        options?: ContentWriteOptions,
    ) => Promise<{ digest: string }>
}

export async function saveUnkeyedEntryDraft<Data extends { order: number }>(
    collection: DraftCollection<Data>,
    options: {
        id?: string
        order?: number
        session?: string
        fields: (order: number) => NoInfer<Data>
    },
) {
    const id = options.id?.trim() ? validateDocumentId(options.id) : crypto.randomUUID()
    const draft = options.id?.trim() ? await collection.get(id, { ref: 'draft' }) : null
    const order =
        options.order ??
        draft?.data.order ??
        appendOrder(await listAllCollectionItems(collection, 'draft'))

    const writeOptions: ContentWriteOptions = { ifDigest: draft?.digest ?? null }
    if (options.session) writeOptions.session = options.session
    await collection.save(id, { data: options.fields(order) }, writeOptions)
    return id
}

export async function saveEntryDraft<
    Key extends EntryKey,
    Data extends Record<Key, string> & { order: number },
>(
    collection: DraftCollection<Data>,
    options: {
        id?: string
        key: Key
        label: string
        data: { order?: number } & Partial<Record<Key, string>>
        body?: string
        session?: string
        fields: (slug: string, order: number, previous?: NoInfer<Data>) => NoInfer<Data>
        idPrefix?: string
        generateKey?: (label: string) => string
        suffixGeneratedKey?: (base: string, suffix: number) => string
        sameScope?: (data: NoInfer<Data>) => boolean
        allowGeneratedKey?: (slug: string) => boolean
        conflictMessage?: string
        validate?: (
            id: string,
            data: NoInfer<Data>,
            previous: NoInfer<Data> | undefined,
            getEntries: () => Promise<Array<DraftEntry<NoInfer<Data>>>>,
        ) => Promise<void>
        beforeSave?: (id: string, data: NoInfer<Data>, previous?: NoInfer<Data>) => Promise<void>
        onSaveError?: (error: unknown) => Promise<void>
    },
) {
    const { key, data } = options
    const manualKey = data[key]
    const conflictMessage = options.conflictMessage ?? 'An entry with this slug already exists.'
    let cachedEntries: Promise<Array<DraftEntry<Data>>> | undefined
    const getEntries = () => {
        cachedEntries ??= listAllCollectionItems(collection, 'draft')
        return cachedEntries
    }

    let id: string
    let slug: string
    let order: number
    let digest: string | null = null
    let previous: Data | undefined

    if (options.id?.trim()) {
        id = validateDocumentId(options.id)
        const draft = await collection.get(id, { ref: 'draft' })
        previous = draft?.data
        const currentKey = manualKey ?? previous?.[key]
        if (currentKey === undefined)
            throw createError({ status: 404, statusText: 'Document not found' })

        slug = currentKey
        digest = draft?.digest ?? null
        if (!previous || slug !== previous[key]) {
            const entries = await getEntries()
            const duplicate = entries.some(
                (entry) =>
                    entry.id !== id &&
                    (!options.sameScope || options.sameScope(entry.data)) &&
                    entry.data[key] === slug,
            )
            if (duplicate) {
                throw createError({
                    status: 409,
                    statusText: conflictMessage,
                    message: conflictMessage,
                })
            }
        }
        order = data.order ?? previous?.order ?? appendOrder(await getEntries())
    } else {
        const base =
            manualKey ??
            options.generateKey?.(options.label) ??
            (await generateEntrySlug(options.label))
        const entries = await getEntries()
        const ids = new Set(entries.map((entry) => entry.id))
        const keys = new Set<string>(
            entries
                .filter((entry) => !options.sameScope || options.sameScope(entry.data))
                .map((entry) => entry.data[key]),
        )
        const makeId = (value: string) => {
            const prefix = options.idPrefix ?? ''
            return buildDocumentId(
                (manualKey === undefined
                    ? prefix.slice(0, Math.max(0, 100 - value.length))
                    : prefix) + value,
            )
        }
        slug = base
        id = makeId(slug)
        if (manualKey === undefined) {
            let found = !(
                ids.has(id) ||
                keys.has(slug) ||
                options.allowGeneratedKey?.(slug) === false
            )
            for (let suffix = 2; !found && suffix <= maxKeySuffixAttempts + 1; suffix++) {
                slug = options.suffixGeneratedKey?.(base, suffix) ?? `${base}_${suffix}`
                id = makeId(slug)
                found = !(
                    ids.has(id) ||
                    keys.has(slug) ||
                    options.allowGeneratedKey?.(slug) === false
                )
            }
            if (!found) {
                throw createError({
                    status: 409,
                    statusText: conflictMessage,
                    message: conflictMessage,
                })
            }
        } else if (ids.has(id) || keys.has(slug)) {
            throw createError({
                status: 409,
                statusText: conflictMessage,
                message: conflictMessage,
            })
        }
        order = data.order ?? appendOrder(entries)
    }

    const fields = options.fields(slug, order, previous)
    await options.validate?.(id, fields, previous, getEntries)
    await options.beforeSave?.(id, fields, previous)
    const writeOptions: ContentWriteOptions = { ifDigest: digest }
    if (options.session) writeOptions.session = options.session
    try {
        const saved = await collection.save(id, { data: fields, body: options.body }, writeOptions)
        return { id, slug, digest: saved.digest }
    } catch (error) {
        await options.onSaveError?.(error)
        throw error
    }
}
