import { describe, expect, it } from 'vitest';
import { ConflictError, isStageEvent, NotFoundError, type PiShiftWebhookEvent, type WebhookEvent } from '../src/index.js';
import { deliver, json, mockClient, webhookExample, webhookNames } from './helpers.js';

const member = (status = 'on_stage', seat: number | null = 2) => ({
    identity: 'amina-7',
    status,
    seat,
    hand_raised_at: null,
    invited_at: null,
    on_stage_at: status === 'on_stage' ? '2026-12-20T10:00:03.410Z' : null,
});

const stage = (extra: Record<string, unknown> = {}) => ({
    room: 'class 17',
    seats: 4,
    locked_seats: [],
    sources: ['microphone'],
    on_stage: [member()],
    invited: [],
    hands: [],
    ...extra,
});

describe('stage', () => {
    it('get and update the stage of a room with an encoded name', async () => {
        const { live, last } = mockClient(json(200, { data: stage() }), json(200, { data: stage({ seats: null, sources: ['microphone', 'camera'] }) }));

        const got = await live.stage.get('class 17');
        expect([last().method, last().url.pathname, last().body]).toEqual(['GET', '/api/v1/rooms/class%2017/stage', undefined]);
        expect(last().headers.Authorization).toBe('Bearer plk_test_key');
        expect(got.on_stage[0]!.seat).toBe(2);

        const updated = await live.stage.update('class 17', { seats: null, sources: ['microphone', 'camera'] });
        expect([last().method, last().url.pathname]).toEqual(['PATCH', '/api/v1/rooms/class%2017/stage']);
        expect(last().body).toEqual({ seats: null, sources: ['microphone', 'camera'] });
        expect(updated.seats).toBeNull();
    });

    it('locks and unlocks seats', async () => {
        const { live, last } = mockClient(json(200, { data: stage({ locked_seats: [3] }) }), json(200, { data: stage() }));

        expect((await live.stage.lockSeat('class-17', 3)).locked_seats).toEqual([3]);
        expect([last().method, last().url.pathname]).toEqual(['POST', '/api/v1/rooms/class-17/stage/seats/3/lock']);

        expect((await live.stage.unlockSeat('class-17', 3)).locked_seats).toEqual([]);
        expect([last().method, last().url.pathname]).toEqual(['DELETE', '/api/v1/rooms/class-17/stage/seats/3/lock']);
    });

    it('invite and bring send the seat only when given', async () => {
        const { live, last } = mockClient(
            json(200, { data: member('invited', 2) }),
            json(200, { data: member('invited', 1) }),
            json(200, { data: member('on_stage', 3) }),
            json(200, { data: member('on_stage', 1) }),
        );

        expect((await live.stage.invite('class-17', 'amina@7', { seat: 2 })).status).toBe('invited');
        expect([last().method, last().url.pathname, last().body]).toEqual(['POST', '/api/v1/rooms/class-17/stage/amina%407/invite', { seat: 2 }]);

        await live.stage.invite('class-17', 'amina-7');
        expect(last().body).toBeUndefined();

        expect((await live.stage.bring('class-17', 'amina-7', { seat: 3 })).seat).toBe(3);
        expect([last().url.pathname, last().body]).toEqual(['/api/v1/rooms/class-17/stage/amina-7/bring', { seat: 3 }]);

        await live.stage.bring('class-17', 'amina-7');
        expect(last().body).toBeUndefined();
    });

    it('sends someone back and lowers a hand', async () => {
        const { live, last } = mockClient(json(200, { data: member('audience', null) }), json(200, { data: member('audience', null) }));

        expect((await live.stage.sendBack('class-17', 'amina-7')).status).toBe('audience');
        expect([last().method, last().url.pathname, last().body]).toEqual(['POST', '/api/v1/rooms/class-17/stage/amina-7/send-back', undefined]);

        await live.stage.lowerHand('class-17', 'amina-7');
        expect([last().method, last().url.pathname]).toEqual(['DELETE', '/api/v1/rooms/class-17/stage/amina-7/hand']);
    });

    it('API errors become typed errors', async () => {
        const { live } = mockClient(
            json(409, { error: { code: 'seat_taken', message: 'Seat 2 is taken.' } }),
            json(404, { error: { code: 'not_in_room', message: 'amina-7 is not in the room.' } }),
        );

        const taken = await live.stage.bring('class-17', 'amina-7', { seat: 2 }).catch((e: unknown) => e);
        expect(taken).toBeInstanceOf(ConflictError);
        expect(taken).toMatchObject({ code: 'seat_taken', status: 409 });
        await expect(live.stage.invite('class-17', 'amina-7')).rejects.toMatchObject({ name: NotFoundError.name, code: 'not_in_room' });
    });
});

describe('stage webhooks', () => {
    it('every documented stage webhook verifies and narrows to a stage event', () => {
        const names = webhookNames('stage.');
        expect(names.sort()).toEqual(['stage.hand_lowered', 'stage.hand_raised', 'stage.invite_cancelled', 'stage.invite_refused', 'stage.invited', 'stage.joined', 'stage.left']);

        for (const name of names) {
            const event = deliver<WebhookEvent>(webhookExample(name));
            expect(isStageEvent(event), name).toBe(true);
            if (isStageEvent(event)) {
                expect(event.event).toBe(name);
                expect(event.room).toBe('live-1');
                expect(event.identity).toBe('amina-7');
            }
        }
    });

    it('the typed union narrows on the event name', () => {
        const seen: string[] = [];
        for (const name of webhookNames('stage.')) {
            const event = deliver<PiShiftWebhookEvent>(webhookExample(name));
            switch (event.event) {
                case 'stage.invited':
                    seen.push(`invited to ${event.seat} by ${event.by}`);
                    break;
                case 'stage.left':
                    seen.push(`left: ${event.reason}`);
                    break;
                case 'stage.hand_lowered':
                    seen.push(`hand down: ${event.reason}`);
                    break;
                default:
                    break;
            }
        }
        expect(seen.sort()).toEqual(['hand down: lowered', 'invited to 2 by app', 'left: sent_back']);
    });

    it('other events are not stage events', () => {
        expect(isStageEvent(deliver(webhookExample('live.started')))).toBe(false);
        expect(isStageEvent({ id: 'EV_1', event: 'participant_joined', created_at: '', project: 'acme', room: { name: 'x', sid: null } })).toBe(false);
    });
});
