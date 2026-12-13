import { createHmac, timingSafeEqual } from 'node:crypto';
import { InvalidSignatureError } from './errors.js';
import type { CallPush, CallWebhookEvent, WebhookEvent } from './types.js';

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
 */
export function verifyWebhook(body: string | Uint8Array, signatureHeader: string | null | undefined, secret: string, options: VerifyOptions = {}): WebhookEvent {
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
        return JSON.parse(raw) as WebhookEvent;
    } catch {
        throw new InvalidSignatureError('The webhook body is not JSON.', 'invalid_body');
    }
}

/** Narrows a verified webhook to a call event (call.ringing, call.accepted, …). */
export function isCallEvent(event: WebhookEvent): event is WebhookEvent & CallWebhookEvent {
    return typeof event.event === 'string' && event.event.startsWith('call.') && typeof event.call === 'object' && event.call !== null;
}

/** Ringing goes as an APNs VoIP push (for CallKit); stopping as a background push. */
export function isVoipPush(push: CallPush): boolean {
    return push.apns.headers['apns-push-type'] === 'voip';
}
