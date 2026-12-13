import { describe, expect, it } from 'vitest';
import { ConflictError, ForbiddenError, isMeetingEvent, NotFoundError, ValidationError, type PiShiftWebhookEvent, type WebhookEvent } from '../src/index.js';
import { deliver, json, mockClient, webhookExample, webhookNames } from './helpers.js';

const ID = '01kc7m3q9x2v4b6n8p0r2t4w6y';

const meeting = (state = 'scheduled', extra: Record<string, unknown> = {}) => ({
    id: ID,
    room: `meeting_${ID}`,
    title: 'Tajweed, lesson 4',
    state,
    end_reason: null,
    host: { identity: 'teacher-1', name: 'Ustadh Ali' },
    starts_at: '2026-12-20T10:00:00+00:00',
    duration_minutes: 45,
    join_opens_at: '2026-12-20T09:45:00+00:00',
    join_closes_at: '2026-12-20T11:45:00+00:00',
    has_passcode: true,
    lobby: true,
    screen_share: 'everyone',
    metadata: null,
    participants: 0,
    peak_participants: 0,
    duration_seconds: 0,
    created_at: '2026-12-18T08:00:00+00:00',
    started_at: null,
    ended_at: null,
    ...extra,
});

const person = (status = 'waiting') => ({ identity: 'student-42', name: 'Aicha', status, asked_at: '2026-12-20T09:59:30+00:00', decided_at: status === 'waiting' ? null : '2026-12-20T10:00:05+00:00' });

describe('meetings', () => {
    it('schedule sends the meeting with an idempotency key and returns it', async () => {
        const { live, last } = mockClient(json(201, { data: meeting() }));

        const scheduled = await live.meetings.schedule({
            host: { identity: 'teacher-1', name: 'Ustadh Ali' },
            title: 'Tajweed, lesson 4',
            starts_at: '2026-12-20T10:00:00Z',
            duration_minutes: 45,
            passcode: '4821',
            lobby: true,
            idempotencyKey: 'lesson-4',
        });

        expect([last().method, last().url.pathname]).toEqual(['POST', '/api/v1/meetings']);
        expect(last().headers['Idempotency-Key']).toBe('lesson-4');
        expect(last().body).toEqual({ host: { identity: 'teacher-1', name: 'Ustadh Ali' }, title: 'Tajweed, lesson 4', starts_at: '2026-12-20T10:00:00Z', duration_minutes: 45, passcode: '4821', lobby: true });
        expect(scheduled.has_passcode).toBe(true);
        expect(scheduled).not.toHaveProperty('passcode');
    });

    it('schedule without a key sends no idempotency header', async () => {
        const { live, last } = mockClient(json(201, { data: meeting() }));

        await live.meetings.schedule({ host: { identity: 'teacher-1' } });

        expect(last().headers['Idempotency-Key']).toBeUndefined();
        expect(last().body).toEqual({ host: { identity: 'teacher-1' } });
    });

    it('get, update, cancel and end', async () => {
        const { live, last } = mockClient(
            json(200, { data: meeting() }),
            json(200, { data: meeting('scheduled', { screen_share: 'host', has_passcode: false }) }),
            json(200, { data: meeting('cancelled', { end_reason: 'cancelled' }) }),
            json(200, { data: meeting('ended', { end_reason: 'ended' }) }),
        );

        expect((await live.meetings.get(ID)).id).toBe(ID);
        expect([last().method, last().url.pathname]).toEqual(['GET', `/api/v1/meetings/${ID}`]);

        expect((await live.meetings.update(ID, { screen_share: 'host', passcode: null })).screen_share).toBe('host');
        expect([last().method, last().url.pathname, last().body]).toEqual(['PATCH', `/api/v1/meetings/${ID}`, { screen_share: 'host', passcode: null }]);

        expect((await live.meetings.cancel(ID)).state).toBe('cancelled');
        expect([last().method, last().url.pathname, last().body]).toEqual(['POST', `/api/v1/meetings/${ID}/cancel`, undefined]);

        expect((await live.meetings.end(ID)).end_reason).toBe('ended');
        expect([last().method, last().url.pathname]).toEqual(['POST', `/api/v1/meetings/${ID}/end`]);
    });

    it('join sends the passcode and returns the meeting and the way in', async () => {
        const join = { token: 'jwt', url: 'wss://media.test', room: `meeting_${ID}`, identity: 'student-42', role: 'waiting', expires_at: '2026-12-20T16:00:00+00:00' };
        const { live, last } = mockClient(json(200, { data: meeting('live'), join }));

        const res = await live.meetings.join(ID, { identity: 'student-42', name: 'Aicha', passcode: '4821' });

        expect([last().method, last().url.pathname, last().body]).toEqual(['POST', `/api/v1/meetings/${ID}/join`, { identity: 'student-42', name: 'Aicha', passcode: '4821' }]);
        expect(res.meeting.state).toBe('live');
        expect(res.join.role).toBe('waiting');
    });

    it('host controls: participants, admit, deny, mute, mute all and remove', async () => {
        const { live, last } = mockClient(
            json(200, { data: [person()] }),
            json(200, { data: person('admitted') }),
            json(200, { data: person('denied') }),
            json(200, { data: { identity: 'student-42', muted_tracks: 1 } }),
            json(200, { data: { muted_participants: 7 } }),
            json(200, { data: { identity: 'student-42', status: 'removed' } }),
        );

        expect((await live.meetings.participants(ID, { status: 'waiting' }))[0]!.status).toBe('waiting');
        expect([last().method, last().url.pathname, last().url.search]).toEqual(['GET', `/api/v1/meetings/${ID}/participants`, '?status=waiting']);

        expect((await live.meetings.admit(ID, 'student@42')).status).toBe('admitted');
        expect([last().method, last().url.pathname]).toEqual(['POST', `/api/v1/meetings/${ID}/participants/student%4042/admit`]);

        expect((await live.meetings.deny(ID, 'student-42')).decided_at).not.toBeNull();
        expect(last().url.pathname).toBe(`/api/v1/meetings/${ID}/participants/student-42/deny`);

        expect(await live.meetings.mute(ID, 'student-42')).toBe(1);
        expect([last().method, last().url.pathname]).toEqual(['POST', `/api/v1/meetings/${ID}/participants/student-42/mute`]);

        expect(await live.meetings.muteAll(ID)).toBe(7);
        expect([last().method, last().url.pathname]).toEqual(['POST', `/api/v1/meetings/${ID}/mute-all`]);

        expect(await live.meetings.remove(ID, 'student-42')).toEqual({ identity: 'student-42', status: 'removed' });
        expect([last().method, last().url.pathname]).toEqual(['DELETE', `/api/v1/meetings/${ID}/participants/student-42`]);
    });

    it('participants without a filter sends no query; list sends filters and returns the page', async () => {
        const { live, last } = mockClient(json(200, { data: [] }), json(200, { data: [meeting()], meta: { current_page: 1, per_page: 10, total: 1, last_page: 1 } }));

        await live.meetings.participants(ID);
        expect(last().url.search).toBe('');

        const page = await live.meetings.list({ state: 'open', host: 'teacher-1', from: '2026-12-01', to: '2026-12-31', per_page: 10 });
        expect([last().url.pathname, last().url.search]).toEqual(['/api/v1/meetings', '?state=open&host=teacher-1&from=2026-12-01&to=2026-12-31&per_page=10']);
        expect(page.data[0]!.lobby).toBe(true);
    });

    it('API errors become typed errors', async () => {
        const { live } = mockClient(
            json(403, { error: { code: 'wrong_passcode', message: 'The passcode is wrong.' } }),
            json(409, { error: { code: 'meeting_not_open', message: 'Too early.' } }),
            json(404, { error: { code: 'not_found', message: 'Not found.' } }),
            json(422, { error: { code: 'validation_failed', message: 'Bad.', fields: { duration_minutes: ['Too long.'] } } }),
        );

        await expect(live.meetings.join(ID, { identity: 'student-42', passcode: '0000' })).rejects.toMatchObject({ name: ForbiddenError.name, code: 'wrong_passcode', status: 403 });
        await expect(live.meetings.join(ID, { identity: 'student-42' })).rejects.toBeInstanceOf(ConflictError);
        await expect(live.meetings.admit(ID, 'nobody')).rejects.toBeInstanceOf(NotFoundError);
        const invalid = await live.meetings.update(ID, { duration_minutes: 5000 }).catch((e: unknown) => e);
        expect(invalid).toBeInstanceOf(ValidationError);
        expect((invalid as ValidationError).fields).toEqual({ duration_minutes: ['Too long.'] });
    });
});

describe('meeting webhooks', () => {
    it('every documented meeting webhook verifies and narrows to a meeting event', () => {
        const names = webhookNames('meeting.');
        expect(names.sort()).toEqual(['meeting.ended', 'meeting.participant_admitted', 'meeting.participant_denied', 'meeting.participant_waiting', 'meeting.started']);

        for (const name of names) {
            const event = deliver<WebhookEvent>(webhookExample(name));
            expect(isMeetingEvent(event), name).toBe(true);
            if (isMeetingEvent(event)) {
                expect(event.event).toBe(name);
                expect(event.meeting.id).toBe(ID);
            }
        }
    });

    it('participant events carry the participant and their status', () => {
        const statuses: Record<string, string> = {};
        for (const name of webhookNames('meeting.')) {
            const event = deliver<PiShiftWebhookEvent>(webhookExample(name));
            switch (event.event) {
                case 'meeting.participant_waiting':
                case 'meeting.participant_admitted':
                case 'meeting.participant_denied':
                    statuses[event.event] = event.participant.status;
                    break;
                case 'meeting.started':
                case 'meeting.ended':
                    expect(event).not.toHaveProperty('participant');
                    break;
                default:
                    break;
            }
        }
        expect(statuses).toEqual({ 'meeting.participant_waiting': 'waiting', 'meeting.participant_admitted': 'admitted', 'meeting.participant_denied': 'denied' });
    });

    it('meeting.ended carries the end reason; other events are not meeting events', () => {
        const ended = deliver(webhookExample('meeting.ended'));
        expect(isMeetingEvent(ended) && ended.meeting.end_reason).toBe('ended');
        expect(isMeetingEvent(deliver(webhookExample('stage.joined')))).toBe(false);
    });
});
