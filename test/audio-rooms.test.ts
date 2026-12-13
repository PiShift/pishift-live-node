import { describe, expect, it } from 'vitest';
import { ConflictError, isAudioRoomEvent, NotFoundError, RateLimitError, type PiShiftWebhookEvent, type WebhookEvent } from '../src/index.js';
import { deliver, json, mockClient, webhookExample, webhookNames } from './helpers.js';

const ID = '01kc4q2m8n3p5r7t9v1w3x5z7a';

const audioRoom = (state = 'waiting', extra: Record<string, unknown> = {}) => ({
    id: ID,
    room: `audio_${ID}`,
    state,
    close_reason: null,
    host: { identity: 'teacher-3', name: 'Amina' },
    title: 'Friday circle',
    metadata: null,
    chat: true,
    seats: 6,
    locked_seats: [],
    speakers: 0,
    listeners: 0,
    peak_speakers: 0,
    peak_listeners: 0,
    duration_seconds: null,
    created_at: '2026-12-20T18:00:00+00:00',
    opened_at: null,
    closed_at: null,
    ...extra,
});

const join = (identity = 'teacher-3', role = 'host') => ({ token: 'jwt', url: 'wss://media.test', room: `audio_${ID}`, identity, role, expires_at: '2026-12-20T20:00:00+00:00' });

describe('audio rooms', () => {
    it('open sends the room with an idempotency key and returns the room and the host join', async () => {
        const { live, last } = mockClient(json(201, { data: audioRoom(), join: join() }));

        const res = await live.audioRooms.open({ host: { identity: 'teacher-3', name: 'Amina' }, title: 'Friday circle', seats: 6, idempotencyKey: 'circle-1' });

        expect([last().method, last().url.pathname]).toEqual(['POST', '/api/v1/audio-rooms']);
        expect(last().headers['Idempotency-Key']).toBe('circle-1');
        expect(last().body).toEqual({ host: { identity: 'teacher-3', name: 'Amina' }, title: 'Friday circle', seats: 6 });
        expect(res.audioRoom.seats).toBe(6);
        expect(res.join).toEqual(join());
    });

    it('open without a key sends no idempotency header; a closed room has no join', async () => {
        const { live, last } = mockClient(json(200, { data: audioRoom('closed'), join: null }));

        const res = await live.audioRooms.open({ host: { identity: 'teacher-3' } });

        expect(last().headers['Idempotency-Key']).toBeUndefined();
        expect(res.join).toBeNull();
    });

    it('get, join, muteSpeaker and close', async () => {
        const { live, last } = mockClient(
            json(200, { data: audioRoom('open', { listeners: 40 }) }),
            json(200, { data: audioRoom('open'), join: join('student-42', 'listener') }),
            json(200, { data: { identity: 'student-42', track_sid: 'TR_1', muted: true } }),
            json(200, { data: { identity: 'student-42', track_sid: 'TR_1', muted: false } }),
            json(200, { data: audioRoom('closed', { close_reason: 'closed' }) }),
        );

        expect((await live.audioRooms.get(ID)).listeners).toBe(40);
        expect([last().method, last().url.pathname]).toEqual(['GET', `/api/v1/audio-rooms/${ID}`]);

        const listener = await live.audioRooms.join(ID, { identity: 'student-42' });
        expect([last().method, last().url.pathname, last().body]).toEqual(['POST', `/api/v1/audio-rooms/${ID}/join`, { identity: 'student-42' }]);
        expect(listener.join.role).toBe('listener');

        expect(await live.audioRooms.muteSpeaker(ID, 'student@42')).toEqual({ identity: 'student-42', track_sid: 'TR_1', muted: true });
        expect([last().method, last().url.pathname, last().body]).toEqual(['POST', `/api/v1/audio-rooms/${ID}/speakers/student%4042/mute`, { muted: true }]);

        expect((await live.audioRooms.muteSpeaker(ID, 'student-42', false)).muted).toBe(false);
        expect(last().body).toEqual({ muted: false });

        expect((await live.audioRooms.close(ID)).close_reason).toBe('closed');
        expect([last().method, last().url.pathname]).toEqual(['POST', `/api/v1/audio-rooms/${ID}/close`]);
    });

    it('list sends filters and returns the page', async () => {
        const { live, last } = mockClient(json(200, { data: [audioRoom()], meta: { current_page: 1, per_page: 50, total: 1, last_page: 1 } }));

        const page = await live.audioRooms.list({ state: 'active', to: '2026-12-31' });

        expect(last().url.search).toBe('?state=active&to=2026-12-31');
        expect(page.meta.total).toBe(1);
    });

    it('API errors become typed errors', async () => {
        const { live } = mockClient(
            json(409, { error: { code: 'audio_room_closed', message: 'The room is closed.' } }),
            json(429, { error: { code: 'room_full', message: 'The room is full.' } }),
            json(404, { error: { code: 'not_in_room', message: 'student-42 is not in the room.' } }),
        );

        await expect(live.audioRooms.join(ID, { identity: 'student-42' })).rejects.toMatchObject({ name: ConflictError.name, code: 'audio_room_closed' });
        await expect(live.audioRooms.join(ID, { identity: 'student-42' })).rejects.toBeInstanceOf(RateLimitError);
        await expect(live.audioRooms.muteSpeaker(ID, 'student-42')).rejects.toBeInstanceOf(NotFoundError);
    });
});

describe('audio room webhooks', () => {
    it('every documented audio room webhook verifies and narrows to an audio room event', () => {
        const names = webhookNames('audio_room.');
        expect(names.sort()).toEqual(['audio_room.closed', 'audio_room.opened']);

        for (const name of names) {
            const event = deliver<WebhookEvent>(webhookExample(name));
            expect(isAudioRoomEvent(event), name).toBe(true);
            if (isAudioRoomEvent(event)) {
                expect(event.event).toBe(name);
                expect(event.audio_room.id).toBe(ID);
            }
        }
    });

    it('audio_room.closed carries the close reason and peaks', () => {
        const event = deliver<PiShiftWebhookEvent>(webhookExample('audio_room.closed'));
        if (event.event !== 'audio_room.closed') throw new Error('expected audio_room.closed');
        expect(event.audio_room.close_reason).toBe('closed');
        expect(event.audio_room.peak_listeners).toBe(140);
    });

    it('other events are not audio room events', () => {
        expect(isAudioRoomEvent(deliver(webhookExample('live.started')))).toBe(false);
    });
});
