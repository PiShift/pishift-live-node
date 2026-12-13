import { describe, expect, it } from 'vitest';
import {
    AuthenticationError,
    ConflictError,
    ConnectionError,
    ForbiddenError,
    NotFoundError,
    PiShiftLiveError,
    QuotaError,
    RateLimitError,
    ServerError,
    ValidationError,
} from '../src/index.js';
import { json, mockClient } from './helpers.js';

describe('errors', () => {
    it.each([
        [401, 'unauthenticated', AuthenticationError],
        [402, 'quota_exceeded', QuotaError],
        [403, 'service_disabled', ForbiddenError],
        [404, 'not_found', NotFoundError],
        [409, 'service_mismatch', ConflictError],
        [429, 'room_full', RateLimitError],
        [503, 'media_unavailable', ServerError],
    ] as const)('maps %i to a typed error', async (status, code, ErrorClass) => {
        const { live } = mockClient(json(status, { error: { code, message: 'Nope.' } }));

        const error = await live.rooms.list().catch((e: unknown) => e);

        expect(error).toBeInstanceOf(ErrorClass);
        expect(error).toBeInstanceOf(PiShiftLiveError);
        expect(error).toMatchObject({ code, status, message: 'Nope.', name: ErrorClass.name });
    });

    it('carries validation fields', async () => {
        const { live } = mockClient(json(422, { error: { code: 'validation_failed', message: 'Bad.', fields: { room: ['The room field is required.'] } } }));

        const error = await live.tokens.create({ room: '', identity: 'u', role: 'viewer' }).catch((e: unknown) => e);

        expect(error).toBeInstanceOf(ValidationError);
        expect((error as ValidationError).fields).toEqual({ room: ['The room field is required.'] });
    });

    it('handles a non-JSON error body', async () => {
        const { live } = mockClient(new Response('<html>Bad gateway</html>', { status: 502 }));

        await expect(live.rooms.list()).rejects.toMatchObject({ name: 'ServerError', code: 'http_502', message: 'PiShift Live returned HTTP 502.' });
    });

    it('turns network failures into connection errors', async () => {
        const { live } = mockClient(new TypeError('fetch failed'));

        await expect(live.rooms.list()).rejects.toBeInstanceOf(ConnectionError);
    });
});
