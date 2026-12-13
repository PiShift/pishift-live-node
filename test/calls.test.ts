import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { ConflictError, isCallEvent, isVoipPush, NotFoundError, signWebhook, verifyWebhook } from '../src/index.js';
import { json, mockClient } from './helpers.js';

const ID = '01kc4m8yq5r2t7v9w3x6z8a1b0';

const call = (state = 'ringing', extra: Record<string, unknown> = {}) => ({
    id: ID,
    state,
    end_reason: null,
    video: true,
    room: `call_${ID}`,
    caller: 'user-17',
    answered_by: null,
    metadata: { topic: 'Homework' },
    ring_timeout_seconds: 45,
    ring_expires_at: '2026-12-13T14:00:45+00:00',
    seq: 1,
    participants: [
        { identity: 'user-17', name: 'Amina', is_caller: true, status: 'accepted', responded_at: null, joined_at: null, left_at: null },
        { identity: 'user-42', name: null, is_caller: false, status: 'ringing', responded_at: null, joined_at: null, left_at: null },
    ],
    created_at: '2026-12-13T14:00:00+00:00',
    accepted_at: null,
    ended_at: null,
    ...extra,
});

const join = { token: 'jwt', url: 'wss://media.test', room: `call_${ID}`, identity: 'user-17', expires_at: '2026-12-13T20:00:00+00:00' };

type Example = Record<string, unknown>;
const webhooks = (parse(readFileSync(new URL('./fixtures/openapi.yaml', import.meta.url), 'utf8')) as {
    webhooks: Record<string, { post: { requestBody: { content: { 'application/json': { example: Example } } } } }>;
}).webhooks;
const example = (name: string) => webhooks[name]!.post.requestBody.content['application/json'].example;

describe('calls', () => {
    it('start sends the call with an idempotency key and returns the call and the caller join', async () => {
        const { live, last } = mockClient(json(201, { data: call(), join }));

        const { call: started, join: j } = await live.calls.start({
            caller: { identity: 'user-17', name: 'Amina' },
            callees: [{ identity: 'user-42' }],
            video: true,
            ring_timeout: 30,
            idempotencyKey: 'order-9',
        });

        expect(last().method).toBe('POST');
        expect(last().url.toString()).toBe('https://live.test/api/v1/calls');
        expect(last().headers['Idempotency-Key']).toBe('order-9');
        expect(last().body).toEqual({ caller: { identity: 'user-17', name: 'Amina' }, callees: [{ identity: 'user-42' }], video: true, ring_timeout: 30 });
        expect(started.state).toBe('ringing');
        expect(started.participants[0]!.is_caller).toBe(true);
        expect(j).toEqual(join);
    });

    it('start without a key sends no idempotency header, and a null join stays null', async () => {
        const { live, last } = mockClient(json(201, { data: call('busy'), join: null }));

        const res = await live.calls.start({ caller: { identity: 'a' }, callees: [{ identity: 'b' }] });

        expect(last().headers['Idempotency-Key']).toBeUndefined();
        expect(last().body).toEqual({ caller: { identity: 'a' }, callees: [{ identity: 'b' }] });
        expect(res.join).toBeNull();
    });

    it('accept returns the callee join', async () => {
        const { live, last } = mockClient(json(200, { data: call('accepted', { answered_by: 'user-42' }), join: { ...join, identity: 'user-42' } }));

        const res = await live.calls.accept(ID, 'user-42');

        expect(last().url.pathname).toBe(`/api/v1/calls/${ID}/accept`);
        expect(last().body).toEqual({ identity: 'user-42' });
        expect(res.call.answered_by).toBe('user-42');
        expect(res.join?.identity).toBe('user-42');
    });

    it('decline, busy, cancel and end post the identity and return the call', async () => {
        const { live, last } = mockClient(
            json(200, { data: call('declined'), join: null }),
            json(200, { data: call('busy'), join: null }),
            json(200, { data: call('cancelled'), join: null }),
            json(200, { data: call('ended'), join: null }),
        );

        for (const [action, state] of [['decline', 'declined'], ['busy', 'busy'], ['cancel', 'cancelled'], ['end', 'ended']] as const) {
            const res = await live.calls[action](ID, 'user-42');
            expect(last().url.pathname).toBe(`/api/v1/calls/${ID}/${action}`);
            expect(last().body).toEqual({ identity: 'user-42' });
            expect(res.state).toBe(state);
        }
    });

    it('get returns the events; list sends filters and returns the page', async () => {
        const events = [{ seq: 1, type: 'ringing', identity: 'user-17', state: 'ringing', data: {}, at: '2026-12-13T14:00:00+00:00' }];
        const { live, last } = mockClient(
            json(200, { data: call('ringing', { events }) }),
            json(200, { data: [call()], meta: { current_page: 1, per_page: 20, total: 21, last_page: 2 } }),
        );

        expect((await live.calls.get(ID)).events).toEqual(events);
        const page = await live.calls.list({ state: 'live', identity: 'user-42', per_page: 20 });
        expect(last().url.search).toBe('?state=live&identity=user-42&per_page=20');
        expect(page.meta.total).toBe(21);
    });

    it('API errors become typed errors', async () => {
        const { live } = mockClient(
            json(409, { error: { code: 'invalid_transition', message: 'The call is already over.' } }),
            json(404, { error: { code: 'not_found', message: 'No such call.' } }),
        );

        const conflict = await live.calls.accept(ID, 'user-42').catch((e: unknown) => e);
        expect(conflict).toBeInstanceOf(ConflictError);
        expect(conflict).toMatchObject({ code: 'invalid_transition', status: 409 });
        await expect(live.calls.get(ID)).rejects.toBeInstanceOf(NotFoundError);
    });
});

describe('call webhooks', () => {
    it('every documented call webhook verifies and narrows to a call event', () => {
        const names = Object.keys(webhooks).filter((n) => n.startsWith('call.'));
        expect(names).toHaveLength(8);

        for (const name of names) {
            const body = JSON.stringify(example(name));
            const t = Math.floor(Date.now() / 1000);
            const event = verifyWebhook(body, `t=${t},v1=${signWebhook(body, t, 'whsec_x')}`, 'whsec_x');

            expect(isCallEvent(event), name).toBe(true);
            if (isCallEvent(event)) {
                expect(event.event).toBe(name);
                expect(event.seq).toBe(event.call.seq);
            }
        }
    });

    it('ringing carries a VoIP push for the callees; accepted a background one; ended none', () => {
        const ringing = example('call.ringing') as { push: Parameters<typeof isVoipPush>[0] };
        expect(ringing.push.to).toEqual(['user-42']);
        expect(isVoipPush(ringing.push)).toBe(true);
        expect(ringing.push.fcm.android.priority).toBe('high');

        expect(isVoipPush((example('call.accepted') as typeof ringing).push)).toBe(false);
        expect(example('call.ended')).not.toHaveProperty('push');
    });

    it('room events are not call events', () => {
        expect(isCallEvent({ id: 'EV_1', event: 'participant_joined', created_at: '', project: 'acme' })).toBe(false);
    });
});
