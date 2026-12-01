import { expect, test } from 'vitest'

import { artFieldsSchema, artImageSchema } from '../shared/utils/contentSchemas'

test('artImageSchema accepts optional depth map metadata and rejects invalid depth entries', () => {
    const plain = artImageSchema.parse({ pathname: 'artwork-123.png', contentType: 'image/png' })
    expect(plain.depth).toBeUndefined()

    const withDepth = artFieldsSchema.parse({
        title: 'Parallax Artwork',
        slug: 'parallax-artwork',
        images: [
            {
                pathname: 'artwork-123.png',
                contentType: 'image/png',
                size: 2048,
                depth: {
                    pathname: 'art-depths/artwork-456.png',
                    contentType: 'image/png',
                    size: 512,
                },
            },
        ],
    })
    expect(withDepth.images[0]?.depth?.pathname).toBe('art-depths/artwork-456.png')

    expect(() =>
        artImageSchema.parse({
            pathname: 'artwork-123.png',
            depth: { pathname: '' },
        }),
    ).toThrow()
})
