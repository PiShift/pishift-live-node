import { describe, expect, it } from 'vitest';
import { PiShiftLive } from '../src/index.js';
import { json, mockClient } from './helpers.js';

const room = { name: 'class 17', sid: 'RM_1', participants: 3, publishers: 1, max_participants: 50, metadata: '', recording: false, created_at: null };
const participant = { identity: 'a@b', name: 'A', role: 'speaker', state: 'ACTIVE', metadata: '', joined_at: null, can_publish: true, can_publish_sources: ['microphone'], tracks: [] };

describe('PiShiftLive', () => {
    it('creates tokens with the key, headers and body', async () => {
        const { live, last } = mockClient(json(201, { data: { token: 'jwt', url: 'wss://live.test', room: 'class-17', identity: 'student-42', role: 'viewer', service: 'rooms', expires_at: '2026-12-13T14:00:00+00:00' } }));

        const token = await live.tokens.create({ room: 'class-17', identity: 'student-42', role: 'viewer', name: 'Aicha', ttl: 600 });

        expect(last().method).toBe('POST');
        expect(last().url.href).toBe('https://live.test/api/v1/tokens');
        expect(last().headers.Authorization).toBe('Bearer plk_test_key');
        expect(last().headers['Content-Type']).toBe('application/json');
        expect(last().headers['User-Agent']).toMatch(/^pishift-live-node\//);
        expect(last().body).toEqual({ room: 'class-17', identity: 'student-42', role: 'viewer', name: 'Aicha', ttl: 600 });
        expect(token.token).toBe('jwt');
        expect(token.service).toBe('rooms');
    });

    it('drives every room endpoint with encoded names', async () => {
        const { live, last } = mockClient(
            json(200, { data: [room] }),
            json(204, null),
            json(200, { data: room }),
            json(204, null),
            json(200, { data: [participant] }),
            json(204, null),
            json(200, { data: participant }),
            json(200, { data: { track_sid: 'TR_1', muted: true } }),
        );

        expect((await live.rooms.list())[0]!.participants).toBe(3);

        await live.rooms.delete('class 17');
        expect([last().method, last().url.pathname]).toEqual(['DELETE', '/api/v1/rooms/class%2017']);

        await live.rooms.updateMetadata('class 17', '{"topic":"x"}');
        expect([last().method, last().body]).toEqual(['PATCH', { metadata: '{"topic":"x"}' }]);

        await live.rooms.sendData('class 17', 'hello', { topic: 'chat', identities: ['a@b'] });
        expect(last().body).toEqual({ payload: 'hello', topic: 'chat', identities: ['a@b'] });

        expect((await live.rooms.participants('class 17'))[0]!.role).toBe('speaker');

        await live.rooms.removeParticipant('class 17', 'a@b');
        expect(last().url.pathname).toBe('/api/v1/rooms/class%2017/participants/a%40b');

        expect((await live.rooms.updateRole('class 17', 'a@b', 'speaker')).role).toBe('speaker');
        expect([last().method, last().body]).toEqual(['PUT', { role: 'speaker' }]);

        expect(await live.rooms.mute('class 17', 'a@b', 'TR_1')).toBe(true);
        expect(last().body).toEqual({ track_sid: 'TR_1', muted: true });
    });

    it('lists and reads sessions, leaving out empty filters', async () => {
        const session = { id: 7, room: 'class-17', service: 'rooms', status: 'ended', started_at: '2026-12-13T13:00:00Z', ended_at: null, duration_seconds: 60, had_video: false, peak_participants: 2, participants: 2 };
        const { live, last } = mockClient(
            json(200, { data: [session], meta: { current_page: 1, per_page: 10, total: 11, last_page: 2 } }),
            json(200, { data: { ...session, participant_sessions: [] } }),
        );

        const page = await live.sessions.list({ room: 'class-17', status: 'ended', per_page: 10, from: undefined });
        expect(Object.fromEntries(last().url.searchParams)).toEqual({ room: 'class-17', status: 'ended', per_page: '10' });
        expect(page.meta.total).toBe(11);

        expect((await live.sessions.get(7)).participant_sessions).toEqual([]);
        expect(last().url.pathname).toBe('/api/v1/sessions/7');
    });

    it('reads usage, the project and the subscription', async () => {
        const { live, last } = mockClient(
            json(200, { data: { from: '2026-12-01', to: '2026-12-13', totals: { participant_minutes: 15.5, video_participant_minutes: 5, peak_participants: 9, rooms: 2 }, days: [], services: [], rooms: [] } }),
            json(200, { data: { name: 'Acme', slug: 'acme', livekit_url: 'wss://x', limits: { max_participants_per_room: 50, max_concurrent_rooms: 5, max_room_minutes: 240 }, services: [{ name: 'calls', label: 'Calls', settings: { max_participants: 2 } }], roles: [] } }),
            json(200, { data: null }),
        );

        expect((await live.usage.get({ from: '2026-12-01', to: '2026-12-13' })).totals.participant_minutes).toBe(15.5);
        expect(last().url.search).toBe('?from=2026-12-01&to=2026-12-13');
        expect((await live.project()).services[0]!.settings).toEqual({ max_participants: 2 });
        expect(await live.subscription()).toBeNull();
    });

    it('refuses an empty key', () => {
        expect(() => new PiShiftLive({ apiKey: '' })).toThrow(TypeError);
    });
});
