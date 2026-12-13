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

### Errors

Every API error is a `PiShiftLiveError` with `code` (the API's code), `status` and, for validation, `fields`:

| Error | Status | Typical codes |
|---|---|---|
| `AuthenticationError` | 401 | `unauthenticated` |
| `QuotaError` | 402 | `quota_exceeded`, `subscription_inactive` |
| `ForbiddenError` | 403 | `service_disabled` |
| `NotFoundError` | 404 | `not_found` |
| `ConflictError` | 409 | `service_mismatch` |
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

## Development

```bash
npm install
npm run check          # typecheck, tests, build
npm run sync-openapi   # refresh test/fixtures/openapi.yaml from the API
PISHIFT_LIVE_URL=… PISHIFT_LIVE_KEY=… npm run smoke   # end-to-end against a server
```

The OpenAPI test fails when the API gains an operation this library has no method for. Pushing a `v*` tag publishes to GitHub Packages.
