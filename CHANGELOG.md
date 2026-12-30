# Changelog

## 1.3.0 - unreleased

- Voice agents: `live.agents.start()`, `stop()` and `list()`, with an `Agent` type; `live.tokens.create({ …, agent: 'support' })` has an agent join with the person.
- Webhooks: typed `agent.*` events (`AgentWebhookEvent`, one type per event) and the guard `isAgentEvent()`. `verifyWebhook()` also checks the `agent.action` requests to your actions URL (`AgentActionEvent`).
- `agent_minutes` in usage.

## 1.2.0 - 2026-12-13

- Stage: `live.stage.get()`, `update()`, `lockSeat()`, `unlockSeat()`, `invite()`, `bring()`, `sendBack()` and `lowerHand()`, with `Stage`, `StageMember` and `StageSource` types. The participant-token stage calls (raise a hand, answer an invitation, step down) are for apps, not this library.
- Lives: `live.lives.start()` (with an idempotency key), `get()`, `join()`, `end()` and `list()`, with `Live`, `LiveJoin`, `LiveWithJoin` and `LivePage` types.
- Audio rooms: `live.audioRooms.open()` (with an idempotency key), `get()`, `join()`, `muteSpeaker()`, `close()` and `list()`, with `AudioRoom`, `AudioRoomJoin`, `AudioRoomWithJoin` and `AudioRoomPage` types.
- Meetings: `live.meetings.schedule()` (with an idempotency key), `get()`, `update()`, `cancel()`, `join()`, `end()`, `muteAll()`, `participants()`, `admit()`, `deny()`, `mute()`, `remove()` and `list()`, with `Meeting`, `MeetingParticipant`, `MeetingJoin`, `MeetingWithJoin` and `MeetingPage` types.
- Webhooks: typed `stage.*`, `live.*`, `audio_room.*` and `meeting.*` events (`StageWebhookEvent`, `LiveWebhookEvent`, `AudioRoomWebhookEvent`, `MeetingWebhookEvent`, one type per event), the guards `isStageEvent()`, `isLiveEvent()`, `isAudioRoomEvent()` and `isMeetingEvent()`, and `PiShiftWebhookEvent`, a union of every known event discriminated by `event`. `verifyWebhook<T>()` takes the event type to return; it still returns `WebhookEvent` by default.
- `ServiceName` lists `live_streaming`, `audio_rooms`, `meetings`, `recording` and `agents`.

## 1.1.0 - 2026-12-13

- Calls: `live.calls.start()` (with an idempotency key), `accept()`, `decline()`, `busy()`, `cancel()`, `end()`, `get()` and `list()`, with `Call`, `CallJoin`, `CallWithJoin` and `CallPage` types.
- Call webhooks: `CallWebhookEvent` and `CallPush` types, `isCallEvent()` to narrow a verified event, and `isVoipPush()`.

## 1.0.0 - 2026-12-13

- Tokens, rooms (list, close, metadata, data messages, participants, roles, mute), sessions, usage, project and subscription.
- Typed responses and errors.
- Webhook verification (HMAC-SHA256 with timestamp tolerance).
