# Changelog

## 1.1.0 - 2026-12-13

- Calls: `live.calls.start()` (with an idempotency key), `accept()`, `decline()`, `busy()`, `cancel()`, `end()`, `get()` and `list()`, with `Call`, `CallJoin`, `CallWithJoin` and `CallPage` types.
- Call webhooks: `CallWebhookEvent` and `CallPush` types, `isCallEvent()` to narrow a verified event, and `isVoipPush()`.

## 1.0.0 - 2026-12-13

- Tokens, rooms (list, close, metadata, data messages, participants, roles, mute), sessions, usage, project and subscription.
- Typed responses and errors.
- Webhook verification (HMAC-SHA256 with timestamp tolerance).
