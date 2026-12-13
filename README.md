# @pishift/live

Server library for PiShift Live in Node: give your app's users participant tokens, manage live rooms, read session history and usage, and verify webhooks. TypeScript, no dependencies, ESM and CommonJS, Node 18+.

## Install

The package is on PiShift's private GitHub Packages registry. Point the `@pishift` scope at it, using a GitHub token with `read:packages`:

```ini
# .npmrc
@pishift:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${GITHUB_TOKEN}
```

```bash
npm install @pishift/live
```

## Use

```ts
import { PiShiftLive } from '@pishift/live';

const live = new PiShiftLive({ apiKey: process.env.PISHIFT_LIVE_KEY! }); // plk_…, server-side only

// A token for one person in one room; what they may do comes from the project's role.
const { token, url } = await live.tokens.create({ room: 'class-17', identity: 'student-42', role: 'viewer', name: 'Aicha' });
// send { token, url } to the app, which joins with the PiShift Flutter SDK or any LiveKit client SDK
```

### Rooms

```ts
await live.rooms.list();
await live.rooms.participants('class-17');
await live.rooms.updateRole('class-17', 'student-42', 'speaker'); // permissions change live
await live.rooms.mute('class-17', 'student-42', trackSid);
await live.rooms.sendData('class-17', JSON.stringify({ type: 'quiz' }), { topic: 'quiz' });
await live.rooms.updateMetadata('class-17', '{"topic":"Fractions"}');
await live.rooms.removeParticipant('class-17', 'student-42');
await live.rooms.delete('class-17'); // closes it for everyone
```

### Sessions, usage and the project

```ts
const page = await live.sessions.list({ room: 'class-17', status: 'ended', from: '2026-12-01' });
const session = await live.sessions.get(page.data[0]!.id); // each participant's time, leave reason and quality

const usage = await live.usage.get({ from: '2026-12-01', to: '2026-12-31' });
usage.totals.participant_minutes;

await live.project();      // services, roles, limits
await live.subscription(); // plan and this month's minutes, or null
```

Responses keep the API's snake_case field names, as in the [API reference](https://api.live.pishift.co/api/v1/openapi.yaml).

### Calls

Voice and video calls between your users. Start one from your backend; the caller's app joins with `join` while the callees' phones ring:

```ts
const { call, join } = await live.calls.start({
    caller: { identity: 'user-17', name: 'Amina' },
    callees: [{ identity: 'user-42' }],
    video: true,
    idempotencyKey: requestId, // a retry returns the same call instead of ringing twice
});
// send join.token and join.url to the caller's app

// When a callee taps Answer (or Decline) in your app:
const answered = await live.calls.accept(call.id, 'user-42'); // answered.join for their app
await live.calls.decline(call.id, 'user-42');

await live.calls.busy(call.id, 'user-42');   // their app knows they are busy
await live.calls.cancel(call.id, 'user-17'); // the caller gives up while it rings
await live.calls.end(call.id, 'user-17');    // hang up for everyone (safe to retry)

await live.calls.get(call.id);               // state, people, and every event
await live.calls.list({ state: 'live', identity: 'user-42' });
```

A call rings for 45 seconds by default (`ring_timeout`, 10 to 120), then ends as `missed`.

### Errors

Every API error is a `PiShiftLiveError` with `code` (the API's code), `status` and, for validation, `fields`:

| Error | Status | Typical codes |
|---|---|---|
| `AuthenticationError` | 401 | `unauthenticated` |
| `QuotaError` | 402 | `quota_exceeded`, `subscription_inactive` |
| `ForbiddenError` | 403 | `service_disabled` |
| `NotFoundError` | 404 | `not_found` |
| `ConflictError` | 409 | `service_mismatch`, `invalid_transition`, `idempotency_conflict` |
| `ValidationError` | 422 | `validation_failed`, `unknown_role`, `service_unavailable` |
| `RateLimitError` | 429 | `room_full`, `too_many_rooms`, `too_many_requests` |
| `ServerError` | 5xx | `media_unavailable` |
| `ConnectionError` | — | network error or timeout |

```ts
import { RateLimitError } from '@pishift/live';

try {
    await live.tokens.create({ room: 'class-17', identity: 'student-42', role: 'viewer' });
} catch (error) {
    if (error instanceof RateLimitError && error.code === 'room_full') {
        // tell the user
    }
}
```

## Webhooks

PiShift Live signs every webhook with the project's webhook secret (`whsec_…`). Verify the **raw** body, not re-serialized JSON:

```ts
import express from 'express';
import { verifyWebhook, InvalidSignatureError } from '@pishift/live';

app.post('/webhooks/pishift-live', express.raw({ type: 'application/json' }), (req, res) => {
    try {
        const event = verifyWebhook(req.body, req.header('X-PiShift-Signature'), process.env.PISHIFT_LIVE_WEBHOOK_SECRET!);
        if (event.event === 'participant_joined') {
            // event.room?.name, event.participant?.identity
        }
        res.sendStatus(204);
    } catch (error) {
        if (error instanceof InvalidSignatureError) return res.sendStatus(401);
        throw error;
    }
});
```

Signatures older than 5 minutes are refused (replays). Deliveries are retried until your endpoint answers 2xx, so use `event.id` to ignore duplicates.

### Call webhooks

`call.ringing`, `call.accepted`, `call.declined`, `call.busy`, `call.missed`, `call.cancelled`, `call.ended` and `call.failed` arrive right after the change. `isCallEvent()` narrows the event so `event.call`, `event.seq` and `event.push` are typed. Events that should ring or stop a phone carry `push`: send it to every device of each identity in `push.to` with your own FCM and APNs credentials.

```ts
import { isCallEvent, isVoipPush } from '@pishift/live';

if (isCallEvent(event)) {
    if (event.seq <= (lastSeenSeq.get(event.call.id) ?? 0)) return; // stale or duplicate
    lastSeenSeq.set(event.call.id, event.seq);

    const push = event.push;
    if (push) {
        for (const identity of push.to) {
            for (const device of await devicesOf(identity)) {
                if (device.platform === 'ios') await apns.send(device.token, push.apns.headers, push.apns.payload, { voip: isVoipPush(push) });
                else await fcm.send({ message: { token: device.token, ...push.fcm } });
            }
        }
    }
}
```

## Development

```bash
npm install
npm run check          # typecheck, tests, build
npm run sync-openapi   # refresh test/fixtures/openapi.yaml from the API
PISHIFT_LIVE_URL=… PISHIFT_LIVE_KEY=… npm run smoke   # end-to-end against a server
```

The OpenAPI test fails when the API gains an operation this library has no method for. Pushing a `v*` tag publishes to GitHub Packages.
