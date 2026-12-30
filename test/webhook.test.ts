import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { InvalidSignatureError, signWebhook, verifyWebhook, type PiShiftWebhookEvent } from '../src/index.js';
import { deliver, webhookExample, webhookNames } from './helpers.js';

const SECRET = 'whsec_test';
const BODY = '{"id":"EV_1","event":"participant_joined","created_at":"2026-12-13T13:01:00Z","project":"acme","room":{"name":"class-17","sid":"RM_1"},"participant":{"identity":"student-42","sid":"PA_1","role":"viewer"}}';
const header = (t: number, secret = SECRET, body = BODY) => `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`;

describe('verifyWebhook', () => {
    it('returns the event for a valid signature', () => {
        const event = verifyWebhook(BODY, header(1000), SECRET, { now: 1100 });

        expect(event.event).toBe('participant_joined');
        expect(event.room?.name).toBe('class-17');
        expect(event.participant?.identity).toBe('student-42');
    });

    it('accepts a Buffer body', () => {
        expect(verifyWebhook(Buffer.from(BODY), header(1000), SECRET, { now: 1000 }).id).toBe('EV_1');
    });

    it('signs like the server', () => {
        expect(signWebhook(BODY, 1000, SECRET)).toBe(createHmac('sha256', SECRET).update(`1000.${BODY}`).digest('hex'));
    });

    it('accepts any matching v1 among several', () => {
        expect(verifyWebhook(BODY, `t=1000,v1=deadbeef,${header(1000).split(',')[1]}`, SECRET, { now: 1000 }).id).toBe('EV_1');
    });

    it.each([
        ['wrong secret', BODY, header(1000, 'whsec_other'), 1000, 'invalid_signature'],
        ['tampered body', BODY.replace('viewer', 'host'), header(1000), 1000, 'invalid_signature'],
        ['too old', BODY, header(1000), 1301, 'timestamp_expired'],
        ['from the future', BODY, header(2000), 1000, 'timestamp_expired'],
        ['missing header', BODY, '', 1000, 'invalid_signature'],
        ['no v1', BODY, 't=1000', 1000, 'invalid_signature'],
    ])('refuses %s', (_, body, sig, now, code) => {
        expect(() => verifyWebhook(body, sig, SECRET, { now })).toThrow(InvalidSignatureError);
        try {
            verifyWebhook(body, sig, SECRET, { now });
        } catch (e) {
            expect((e as InvalidSignatureError).code).toBe(code);
        }
    });

    it('refuses an empty secret', () => {
        expect(() => verifyWebhook(BODY, header(1000, ''), '', { now: 1000 })).toThrow(InvalidSignatureError);
    });
});

describe('typed webhook events', () => {
    /** Every name of PiShiftWebhookEvent; the compiler refuses a name the union doesn't have. */
    const KNOWN: PiShiftWebhookEvent['event'][] = [
        'room_started', 'room_finished', 'participant_joined', 'participant_left', 'participant_connection_aborted', 'track_published', 'track_unpublished', 'ping',
        'call.ringing', 'call.accepted', 'call.declined', 'call.busy', 'call.missed', 'call.cancelled', 'call.ended', 'call.failed',
        'stage.hand_raised', 'stage.hand_lowered', 'stage.invited', 'stage.invite_refused', 'stage.invite_cancelled', 'stage.joined', 'stage.left',
        'live.started', 'live.ended',
        'audio_room.opened', 'audio_room.closed',
        'meeting.started', 'meeting.ended', 'meeting.participant_waiting', 'meeting.participant_admitted', 'meeting.participant_denied', 'agent.started', 'agent.action', 'agent.handover', 'agent.ended', 'agent.transcript',
    ];

    it('covers every documented webhook but recordings', () => {
        const documented = webhookNames('').filter((n) => !n.startsWith('recording.'));
        expect([...KNOWN].sort()).toEqual(documented.sort());
    });

    it('verifyWebhook returns the union when asked, narrowed by switch', () => {
        const event = deliver<PiShiftWebhookEvent>(webhookExample('meeting.participant_waiting'));
        expect(event.event === 'meeting.participant_waiting' ? event.participant.identity : null).toBe('student-42');
    });
});
