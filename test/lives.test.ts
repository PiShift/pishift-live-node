import { describe, expect, it } from 'vitest';
import { ConflictError, ForbiddenError, isLiveEvent, type PiShiftWebhookEvent, type WebhookEvent } from '../src/index.js';
import { deliver, json, mockClient, webhookExample, webhookNames } from './helpers.js';

const ID = '01kc4m8yq5r2t7v9w3x6z8a1b0';

const liveStream = (state = 'waiting', extra: Record<string, unknown> = {}) => ({
    id: ID,
    room: `live_${ID}`,
    state,
    end_reason: null,
    host: { identity: 'teacher-3', name: 'Amina' },
    title: 'Maths revision',
    metadata: null,
    chat: true,
    viewers: 0,
    peak_viewers: 0,
    total_viewers: 0,
    duration_seconds: null,
    created_at: '2026-12-20T18:00:00+00:00',
    started_at: null,
    ended_at: null,
    ...extra,
});

const join = (identity = 'teacher-3', role = 'host') => ({ token: 'jwt', url: 'wss://media.test', room: `live_${ID}`, identity, role, expires_at: '2026-12-20T20:00:00+00:00' });

describe('lives', () => {
    it('start sends the live with an idempotency key and returns the live and the host join', async () => {
        const { live, last } = mockClient(json(201, { data: liveStream(), join: join() }));

        const res = await live.lives.start({ host: { identity: 'teacher-3', name: 'Amina' }, title: 'Maths revision', chat: false, ttl: 3600, idempotencyKey: 'lesson-9' });

        expect([last().method, last().url.href]).toEqual(['POST', 'https://live.test/api/v1/lives']);
        expect(last().headers['Idempotency-Key']).toBe('lesson-9');
        expect(last().body).toEqual({ host: { identity: 'teacher-3', name: 'Amina' }, title: 'Maths revision', chat: false, ttl: 3600 });
        expect(res.live.state).toBe('waiting');
        expect(res.join).toEqual(join());
    });

    it('start without a key sends no idempotency header; a retry of an ended live has no join', async () => {
        const { live, last } = mockClient(json(200, { data: liveStream('ended'), join: null }));

        const res = await live.lives.start({ host: { identity: 'teacher-3' } });

        expect(last().headers['Idempotency-Key']).toBeUndefined();
        expect(last().body).toEqual({ host: { identity: 'teacher-3' } });
        expect(res.join).toBeNull();
    });

    it('get, join and end', async () => {
        const { live, last } = mockClient(
            json(200, { data: liveStream('live', { viewers: 12 }) }),
            json(200, { data: liveStream('live'), join: join('student-42', 'viewer') }),
            json(200, { data: liveStream('ended', { end_reason: 'ended' }) }),
        );

        expect((await live.lives.get(ID)).viewers).toBe(12);
        expect([last().method, last().url.pathname]).toEqual(['GET', `/api/v1/lives/${ID}`]);

        const viewer = await live.lives.join(ID, { identity: 'student-42', name: 'Yacine', ttl: 600 });
        expect([last().method, last().url.pathname, last().body]).toEqual(['POST', `/api/v1/lives/${ID}/join`, { identity: 'student-42', name: 'Yacine', ttl: 600 }]);
        expect(viewer.join.role).toBe('viewer');
        expect(viewer.live.state).toBe('live');

        expect((await live.lives.end(ID)).end_reason).toBe('ended');
        expect([last().method, last().url.pathname, last().body]).toEqual(['POST', `/api/v1/lives/${ID}/end`, undefined]);
    });

    it('list sends filters and returns the page', async () => {
        const { live, last } = mockClient(json(200, { data: [liveStream()], meta: { current_page: 2, per_page: 1, total: 3, last_page: 3 } }));

        const page = await live.lives.list({ state: 'open', host: 'teacher-3', from: '2026-12-01', page: 2, per_page: 1 });

        expect(last().url.pathname).toBe('/api/v1/lives');
        expect(last().url.search).toBe('?state=open&host=teacher-3&from=2026-12-01&page=2&per_page=1');
        expect(page.data[0]!.id).toBe(ID);
        expect(page.meta.last_page).toBe(3);
    });

    it('API errors become typed errors', async () => {
        const { live } = mockClient(
            json(409, { error: { code: 'host_already_live', message: 'teacher-3 is already live.' } }),
            json(403, { error: { code: 'service_disabled', message: 'Live streaming is switched off.' } }),
        );

        const busy = await live.lives.start({ host: { identity: 'teacher-3' } }).catch((e: unknown) => e);
        expect(busy).toBeInstanceOf(ConflictError);
        expect(busy).toMatchObject({ code: 'host_already_live', status: 409 });
        await expect(live.lives.list()).rejects.toBeInstanceOf(ForbiddenError);
    });
});

describe('live webhooks', () => {
    it('every documented live webhook verifies and narrows to a live event', () => {
        const names = webhookNames('live.');
        expect(names.sort()).toEqual(['live.ended', 'live.started']);

        for (const name of names) {
            const event = deliver<WebhookEvent>(webhookExample(name));
            expect(isLiveEvent(event), name).toBe(true);
            if (isLiveEvent(event)) {
                expect(event.event).toBe(name);
                expect(event.live.id).toBe(ID);
            }
        }
    });

    it('live.ended carries the end reason and viewer counts', () => {
        const event = deliver<PiShiftWebhookEvent>(webhookExample('live.ended'));
        if (event.event !== 'live.ended') throw new Error('expected live.ended');
        expect(event.live.end_reason).toBe('ended');
        expect(event.live.peak_viewers).toBe(214);
        expect(event.live.total_viewers).toBe(380);
    });

    it('other events are not live events', () => {
        expect(isLiveEvent(deliver(webhookExample('meeting.started')))).toBe(false);
    });
});
