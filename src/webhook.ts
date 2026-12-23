import { createHmac, timingSafeEqual } from 'node:crypto';
import { InvalidSignatureError } from './errors.js';
import type { AgentWebhookEvent, AudioRoomWebhookEvent, CallPush, CallWebhookEvent, LiveWebhookEvent, MeetingWebhookEvent, StageWebhookEvent, WebhookEvent } from './types.js';

/** Seconds a signature stays valid; older deliveries are refused as replays. */
export const WEBHOOK_TOLERANCE = 300;

/** The hex signature PiShift Live puts in v1: HMAC-SHA256 of "{t}.{body}". */
export function signWebhook(body: string, timestamp: number, secret: string): string {
    return createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
}

export interface VerifyOptions {
    tolerance?: number;
    /** Unix seconds to check against (for tests). */
    now?: number;
}

/**
 * Verifies a webhook and returns its event. Pass the raw body exactly as
 * received (a string or Buffer, not re-serialized JSON) and the
 * X-PiShift-Signature header.
 *
 * Ask for `verifyWebhook<PiShiftWebhookEvent>(…)` to get a union you can
 * narrow with `switch (event.event)`.
 */
export function verifyWebhook<T extends { event: string } = WebhookEvent>(
    body: string | Uint8Array,
    signatureHeader: string | null | undefined,
    secret: string,
    options: VerifyOptions = {},
): T {
    if (!secret) throw new InvalidSignatureError('No webhook secret configured.', 'invalid_signature');

    const raw = typeof body === 'string' ? body : Buffer.from(body).toString('utf8');
    let timestamp: number | null = null;
    const signatures: string[] = [];

    for (const part of (signatureHeader ?? '').split(',')) {
        const index = part.indexOf('=');
        if (index < 0) continue;
        const key = part.slice(0, index).trim();
        const value = part.slice(index + 1).trim();
        if (key === 't' && /^\d+$/.test(value)) timestamp = Number(value);
        else if (key === 'v1' && value) signatures.push(value);
    }

    if (timestamp === null || signatures.length === 0) {
        throw new InvalidSignatureError('The X-PiShift-Signature header is missing or malformed.', 'invalid_signature');
    }

    const now = options.now ?? Math.floor(Date.now() / 1000);
    if (Math.abs(now - timestamp) > (options.tolerance ?? WEBHOOK_TOLERANCE)) {
        throw new InvalidSignatureError('The webhook timestamp is too old.', 'timestamp_expired');
    }

    const expected = Buffer.from(signWebhook(raw, timestamp, secret), 'utf8');
    const valid = signatures.some((s) => {
        const given = Buffer.from(s, 'utf8');
        return given.length === expected.length && timingSafeEqual(given, expected);
    });

    if (!valid) throw new InvalidSignatureError('The webhook signature does not match.', 'invalid_signature');

    try {
        return JSON.parse(raw) as T;
    } catch {
        throw new InvalidSignatureError('The webhook body is not JSON.', 'invalid_body');
    }
}

type AnyEvent = { event: string };

const hasObject = (event: AnyEvent, key: string): boolean => {
    const value = (event as Record<string, unknown>)[key];
    return typeof value === 'object' && value !== null;
};

/** Narrows a verified webhook to a call event (call.ringing, call.accepted, …). */
export function isCallEvent<T extends AnyEvent>(event: T): event is T & CallWebhookEvent {
    return typeof event.event === 'string' && event.event.startsWith('call.') && hasObject(event, 'call');
}

/** Narrows a verified webhook to a stage event (stage.hand_raised, stage.joined, …); its `room` is the room's name. */
export function isStageEvent<T extends AnyEvent>(event: T): event is T & StageWebhookEvent {
    return typeof event.event === 'string' && event.event.startsWith('stage.') && typeof (event as Record<string, unknown>).room === 'string';
}

/** Narrows a verified webhook to a live event (live.started, live.ended). */
export function isLiveEvent<T extends AnyEvent>(event: T): event is T & LiveWebhookEvent {
    return typeof event.event === 'string' && event.event.startsWith('live.') && hasObject(event, 'live');
}

/** Narrows a verified webhook to an audio room event (audio_room.opened, audio_room.closed). */
export function isAudioRoomEvent<T extends AnyEvent>(event: T): event is T & AudioRoomWebhookEvent {
    return typeof event.event === 'string' && event.event.startsWith('audio_room.') && hasObject(event, 'audio_room');
}

/** Narrows a verified webhook to a meeting event (meeting.started, meeting.participant_waiting, …). */
export function isMeetingEvent<T extends AnyEvent>(event: T): event is T & MeetingWebhookEvent {
    return typeof event.event === 'string' && event.event.startsWith('meeting.') && hasObject(event, 'meeting');
}

/** Narrows a verified webhook to an agent event (agent.action, agent.handover, agent.transcript, …). */
export function isAgentEvent<T extends AnyEvent>(event: T): event is T & AgentWebhookEvent {
    return typeof event.event === 'string' && event.event.startsWith('agent.') && hasObject(event, 'agent');
}

/** Ringing goes as an APNs VoIP push (for CallKit); stopping as a background push. */
export function isVoipPush(push: CallPush): boolean {
    return push.apns.headers['apns-push-type'] === 'voip';
}
