import { describe, expect, test } from 'vite-plus/test'

import { rethrowContentError } from '../server/utils/adminApi'

describe('rethrowContentError', () => {
    test('rethrows existing HTTP errors with either status or statusCode intact', () => {
        const statusErr = { status: 409, statusText: 'Draft changed' }
        expect(() => rethrowContentError(statusErr)).toThrow(statusErr)

        const statusCodeErr = { statusCode: 400, statusText: 'Bad request' }
        expect(() => rethrowContentError(statusCodeErr)).toThrow(statusCodeErr)
    })

    test('maps content domain error codes to HTTP status codes', () => {
        expect(() =>
            rethrowContentError({ code: 'WORKSPACE_CONFLICT', message: 'Conflict' }),
        ).toThrow(expect.objectContaining({ status: 409, statusText: 'Conflict' }))

        expect(() =>
            rethrowContentError({ code: 'CONTENT_LEASE_HELD', message: 'Locked' }),
        ).toThrow(expect.objectContaining({ status: 409, statusText: 'Locked' }))

        expect(() =>
            rethrowContentError({ code: 'CONTENT_NOT_FOUND', message: 'Missing' }),
        ).toThrow(expect.objectContaining({ status: 404, statusText: 'Missing' }))

        expect(() =>
            rethrowContentError({ code: 'CONTENT_INVALID', message: 'Invalid doc' }),
        ).toThrow(expect.objectContaining({ status: 400, statusText: 'Invalid doc' }))

        expect(() => rethrowContentError(new Error('Boom'), 'Fallback')).toThrow(
            expect.objectContaining({ status: 500, statusText: 'Boom' }),
        )
    })
})
