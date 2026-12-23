# @pishift/live

Server library for PiShift Live in Node: give your app's users participant tokens, manage live rooms, calls, stages, lives, audio rooms, meetings and voice agents, read session history and usage, and verify webhooks. TypeScript, no dependencies, ESM and CommonJS, Node 18+.

## Install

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

### Stage

Any room can have a stage: people on it may publish (microphone, camera, screen), everyone else is the audience. Lives and audio rooms use it on their `room`.

```ts
await live.stage.update('class-17', { seats: 4, sources: ['microphone'] }); // null seats: an open stage
const stage = await live.stage.get('class-17'); // stage.on_stage, stage.invited, stage.hands (in order)

await live.stage.invite('class-17', 'student-42', { seat: 2 }); // they accept or refuse from their app
await live.stage.bring('class-17', 'student-42');               // up now, lowest free seat
await live.stage.sendBack('class-17', 'student-42');            // back to the audience
await live.stage.lowerHand('class-17', 'student-7');
await live.stage.lockSeat('class-17', 4);
await live.stage.unlockSeat('class-17', 4);
```

Participants raise and lower their own hands, accept or refuse invitations, and step down from their **app**, with their own participant token (`/api/v1/stage/...`). Those calls need no API key and are not in this server library: the app makes them directly (the PiShift client SDKs do). Your backend hears about them through the `stage.*` webhooks.

### Lives

One host broadcasting to an audience:

```ts
const { live: stream, join } = await live.lives.start({
    host: { identity: 'teacher-3', name: 'Amina' },
    title: 'Maths revision',
    idempotencyKey: requestId, // a retry returns the same live
});
// send join.token and join.url to the host's app

const viewer = await live.lives.join(stream.id, { identity: 'student-42', name: 'Yacine' }); // viewer.join for their app
await live.stage.bring(stream.room, 'student-42'); // a co-host

await live.lives.get(stream.id);   // viewers, peak_viewers, total_viewers
await live.lives.list({ state: 'open', host: 'teacher-3' });
await live.lives.end(stream.id);
```

### Audio rooms

Audio only: a host, speakers on numbered seats and listeners.

```ts
const { audioRoom, join } = await live.audioRooms.open({ host: { identity: 'teacher-3' }, title: 'Friday circle', seats: 6, idempotencyKey: requestId });

const listener = await live.audioRooms.join(audioRoom.id, { identity: 'student-42' });
await live.stage.bring(audioRoom.room, 'student-42');            // a speaker (microphone only)
await live.audioRooms.muteSpeaker(audioRoom.id, 'student-42');   // or `false` to unmute

await live.audioRooms.get(audioRoom.id);
await live.audioRooms.list({ state: 'active' });
await live.audioRooms.close(audioRoom.id);
```

### Meetings

Scheduled meetings and classes with an optional passcode, a lobby and host controls:

```ts
const meeting = await live.meetings.schedule({
    host: { identity: 'teacher-1', name: 'Ustadh Ali' },
    title: 'Tajweed, lesson 4',
    starts_at: '2026-12-20T10:00:00Z',
    duration_minutes: 45,
    passcode: '4821',
    lobby: true,
    idempotencyKey: requestId,
});

// From 15 minutes before the start; with the lobby on, join.role is 'waiting' until admitted.
const { join } = await live.meetings.join(meeting.id, { identity: 'student-42', name: 'Aicha', passcode: '4821' });

await live.meetings.participants(meeting.id, { status: 'waiting' }); // the lobby
await live.meetings.admit(meeting.id, 'student-42');
await live.meetings.deny(meeting.id, 'student-9');
await live.meetings.mute(meeting.id, 'student-42');  // tracks muted
await live.meetings.muteAll(meeting.id);             // people muted, the host excepted
await live.meetings.remove(meeting.id, 'student-9');

await live.meetings.update(meeting.id, { screen_share: 'host' });
await live.meetings.cancel(meeting.id); // before it starts
await live.meetings.end(meeting.id);    // once it is live
await live.meetings.list({ state: 'open', from: '2026-12-01' });
```

### Voice agents

An agent you described in the console joins a room, talks with one person, and asks your backend for what it doesn't know:

```ts
// The agent joins when the customer does
const { token, url } = await live.tokens.create({ room: 'support-8841', identity: 'customer-42', role: 'speaker', agent: 'support' });

const agent = await live.agents.start('support-8841', 'support'); // or into a room that is already open
await live.agents.stop('support-8841', agent.id);                 // the people stay
await live.agents.list('support-8841');
```

Its questions arrive at your **actions URL**, signed like a webhook. Answer with JSON within 6 seconds:

```ts
import { verifyWebhook, type AgentActionEvent } from '@pishift/live';

app.post('/agent/actions', express.raw({ type: 'application/json' }), async (req, res) => {
    const event = verifyWebhook<AgentActionEvent>(req.body, req.header('X-PiShift-Signature'), process.env.PISHIFT_LIVE_WEBHOOK_SECRET!);

    // participant.identity is who is really in the room; the arguments are only what they said
    const order = await orders.find(event.arguments.order_number, { customer: event.participant?.identity });
    if (!order) return res.status(404).json({ error: 'No order has this number' });
    res.json({ status: order.status });
});
```

### Errors

Every API error is a `PiShiftLiveError` with `code` (the API's code), `status` and, for validation, `fields`:

| Error | Status | Typical codes |
|---|---|---|
| `AuthenticationError` | 401 | `unauthenticated` |
| `QuotaError` | 402 | `quota_exceeded`, `subscription_inactive` |
| `ForbiddenError` | 403 | `service_disabled`, `wrong_passcode`, `not_allowed` |
| `NotFoundError` | 404 | `not_found`, `not_in_room` |
| `ConflictError` | 409 | `service_mismatch`, `invalid_transition`, `idempotency_conflict`, `seat_taken`, `stage_full`, `host_already_live`, `meeting_not_open` |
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

### Stage, live, audio room, meeting and agent webhooks

| Events | Guard | Typed fields |
|---|---|---|
| `stage.hand_raised`, `stage.hand_lowered`, `stage.invited`, `stage.invite_refused`, `stage.invite_cancelled`, `stage.joined`, `stage.left` | `isStageEvent()` | `room` (the room's name), `identity`, `seat`, `by` (`app` or the participant), `reason` |
| `live.started`, `live.ended` | `isLiveEvent()` | `live` |
| `audio_room.opened`, `audio_room.closed` | `isAudioRoomEvent()` | `audio_room` |
| `meeting.started`, `meeting.ended`, `meeting.participant_waiting`, `meeting.participant_admitted`, `meeting.participant_denied` | `isMeetingEvent()` | `meeting`, and `participant` on the participant events |
| `agent.started`, `agent.handover`, `agent.ended`, `agent.transcript` | `isAgentEvent()` | `agent`, `participant` (who it talks to), `reason` and `after` on a handover, `summary` and `messages` on the transcript |

For one discriminated union of every event, ask `verifyWebhook` for `PiShiftWebhookEvent` and switch on `event.event`:

```ts
import { verifyWebhook, type PiShiftWebhookEvent } from '@pishift/live';

const event = verifyWebhook<PiShiftWebhookEvent>(req.body, req.header('X-PiShift-Signature'), secret);
switch (event.event) {
    case 'meeting.participant_waiting':
        notifyHost(event.meeting.host.identity, event.participant.name); // admit or deny
        break;
    case 'stage.hand_raised':
        showHand(event.room, event.identity);
        break;
    case 'live.ended':
        saveStats(event.live.id, event.live.peak_viewers, event.live.duration_seconds);
        break;
    default:
        // events added to the API after this version
}
```

## Development

```bash
npm install
npm run check          # typecheck, tests, build
npm run sync-openapi   # refresh test/fixtures/openapi.yaml from the API
PISHIFT_LIVE_URL=… PISHIFT_LIVE_KEY=… npm run smoke   # end-to-end against a server
```

The OpenAPI test fails when the API gains an operation this library has no method for (the recording endpoints are listed there as not yet covered). Pushing a `v*` tag publishes to GitHub Packages.

## License

MIT. See [LICENSE](LICENSE).
