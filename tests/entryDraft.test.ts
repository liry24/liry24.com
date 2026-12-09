import { expect, test, vi } from 'vitest'

import { saveEntryDraft, saveUnkeyedEntryDraft } from '../server/utils/entryDraft'

interface SampleData {
    slug: string
    order: number
}

function createCollection(docs: Array<{ id: string; data: SampleData; digest: string }>) {
    const byId = new Map(docs.map((doc) => [doc.id, doc]))
    const list = vi.fn(async () => ({
        items: [...byId.values()].map(({ id, data }) => ({ id, data })),
        nextCursor: null,
        revision: 'rev-1',
    }))
    const get = vi.fn(async (id: string) => {
        const doc = byId.get(id)
        return doc ? { data: doc.data, digest: doc.digest } : null
    })
    const save = vi.fn(async () => ({ digest: 'next-digest' }))
    return { list, get, save }
}

test('returns 404 when updating a missing keyed doc without a manual key, and allows explicit-id upserts with duplicate checks', async () => {
    const collection = createCollection([
        { id: 'doc-a', data: { slug: 'taken', order: 0 }, digest: 'd-a' },
    ])

    await expect(
        saveEntryDraft(collection, {
            id: 'missing-doc',
            key: 'slug',
            label: 'Missing',
            data: {},
            fields: (slug, order) => ({ slug, order }),
        }),
    ).rejects.toMatchObject({ status: 404 })

    await expect(
        saveEntryDraft(collection, {
            id: 'new-doc',
            key: 'slug',
            label: 'Duplicate',
            data: { slug: 'taken' },
            fields: (slug, order) => ({ slug, order }),
        }),
    ).rejects.toMatchObject({ status: 409 })

    const created = await saveEntryDraft(collection, {
        id: 'new-doc',
        key: 'slug',
        label: 'Fresh',
        data: { slug: 'fresh' },
        fields: (slug, order) => ({ slug, order }),
    })
    expect(created).toMatchObject({ id: 'new-doc', slug: 'fresh' })

    const unkeyedId = await saveUnkeyedEntryDraft(collection, {
        id: 'custom-unkeyed',
        fields: (order) => ({ slug: 'unused', order }),
    })
    expect(unkeyedId).toBe('custom-unkeyed')
})

test('rejects duplicate slugs when updating an existing document', async () => {
    const collection = createCollection([
        { id: 'doc-a', data: { slug: 'alpha', order: 0 }, digest: 'd-a' },
        { id: 'doc-b', data: { slug: 'beta', order: 1 }, digest: 'd-b' },
    ])

    await expect(
        saveEntryDraft(collection, {
            id: 'doc-a',
            key: 'slug',
            label: 'Alpha',
            data: { slug: 'beta' },
            fields: (slug, order) => ({ slug, order }),
        }),
    ).rejects.toMatchObject({ status: 409 })
    expect(collection.save).not.toHaveBeenCalled()
})

test('shares a single draft list scan between key generation and validate', async () => {
    const collection = createCollection([
        { id: 'doc-a', data: { slug: 'alpha', order: 0 }, digest: 'd-a' },
    ])

    await saveEntryDraft(collection, {
        key: 'slug',
        label: 'Beta',
        data: {},
        generateKey: () => 'beta',
        fields: (slug, order) => ({ slug, order }),
        async validate(_id, _entry, _previous, getEntries) {
            const entries = await getEntries()
            expect(entries).toHaveLength(1)
        },
    })

    expect(collection.list).toHaveBeenCalledTimes(1)
    expect(collection.save).toHaveBeenCalledTimes(1)
})

test('caps generated key suffix retries and avoids negative prefix slicing for long keys', async () => {
    const docs: Array<{ id: string; data: SampleData; digest: string }> = [
        { id: 'taken', data: { slug: 'taken', order: 0 }, digest: 'd-0' },
    ]
    for (let suffix = 2; suffix <= 51; suffix++) {
        const slug = `taken_${suffix}`
        docs.push({ id: slug, data: { slug, order: suffix }, digest: `d-${suffix}` })
    }
    const crowded = createCollection(docs)

    await expect(
        saveEntryDraft(crowded, {
            key: 'slug',
            label: 'Taken',
            data: {},
            generateKey: () => 'taken',
            fields: (slug, order) => ({ slug, order }),
        }),
    ).rejects.toMatchObject({ status: 409 })

    const longSlug = 'a'.repeat(105)
    const empty = createCollection([])
    const saved = await saveEntryDraft(empty, {
        key: 'slug',
        label: 'Long',
        data: {},
        idPrefix: 'prefix-',
        generateKey: () => longSlug,
        fields: (slug, order) => ({ slug, order }),
    })
    expect(saved.id).toBe('a'.repeat(100))
})

test('invokes onSaveError when collection.save fails', async () => {
    const collection = createCollection([
        { id: 'doc-a', data: { slug: 'alpha', order: 0 }, digest: 'd-a' },
    ])
    collection.save.mockRejectedValueOnce(new Error('save conflict'))
    const onSaveError = vi.fn(async () => {})

    await expect(
        saveEntryDraft(collection, {
            id: 'doc-a',
            key: 'slug',
            label: 'Alpha',
            data: { slug: 'alpha' },
            fields: (slug, order) => ({ slug, order }),
            onSaveError,
        }),
    ).rejects.toThrow('save conflict')

    expect(onSaveError).toHaveBeenCalledTimes(1)
})
