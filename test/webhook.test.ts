import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { InvalidSignatureError, signWebhook, verifyWebhook } from '../src/index.js';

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
