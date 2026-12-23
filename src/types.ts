/** Shapes returned by the PiShift Live API (snake_case, as the API sends them). */

export type ServiceName = 'rooms' | 'calls' | 'live_streaming' | 'audio_rooms' | 'meetings' | 'recording' | 'agents' | (string & {});

export interface Token {
    token: string;
    url: string;
    room: string;
    identity: string;
    role: string;
    service: ServiceName;
    expires_at: string;
    /** Only when the token asked for an `agent`. */
    agent?: Agent;
}

export interface CreateTokenParams {
    room: string;
    identity: string;
    /** One of the project's roles; it alone decides what the person may do. */
    role: string;
    name?: string;
    /** Any JSON object other participants can read. */
    metadata?: Record<string, unknown>;
    /** Seconds the token is valid for joining (60–21600). */
    ttl?: number;
    service?: ServiceName;
    /** A voice agent's key: it joins the room when this person does. */
    agent?: string;
}

export interface Project {
    name: string;
    slug: string;
    livekit_url: string;
    limits: {
        max_participants_per_room: number;
        max_concurrent_rooms: number;
        max_room_minutes: number;
        empty_room_timeout_seconds?: number;
    };
    services: { name: ServiceName; label: string; settings: Record<string, unknown> }[];
    roles: { name: string; grants: Record<string, unknown> }[];
}

export interface Room {
    name: string;
    sid: string | null;
    participants: number;
    publishers: number;
    max_participants: number;
    metadata: string;
    recording: boolean;
    created_at: string | null;
}

export interface Track {
    sid: string | null;
    type: string | null;
    source: string | null;
    muted: boolean;
}

export interface Participant {
    identity: string;
    name: string | null;
    role: string | null;
    state: string | null;
    metadata: string;
    joined_at: string | null;
    can_publish: boolean;
    can_publish_sources: string[];
    tracks: Track[];
}

export interface ParticipantQuality {
    grade: 'good' | 'fair' | 'poor' | 'not_reported' | (string & {});
    samples: number;
    rtt_ms?: { avg: number | null; max: number | null };
    jitter_ms?: { avg: number | null; max: number | null };
    packet_loss?: { avg: number | null; max: number | null };
    relay_share?: number | null;
    reconnects?: number;
}

export interface ParticipantSession {
    identity: string;
    role: string | null;
    joined_at: string;
    left_at: string | null;
    duration_seconds: number;
    disconnect_reason: string | null;
    published_audio: boolean;
    published_video: boolean;
    quality?: ParticipantQuality | null;
}

export interface RoomSession {
    id: number;
    room: string;
    service: ServiceName;
    status: 'live' | 'ended';
    started_at: string;
    ended_at: string | null;
    duration_seconds: number;
    had_video: boolean;
    peak_participants: number;
    participants: number;
    quality?: Record<string, unknown> | null;
    participant_sessions?: ParticipantSession[];
}

export interface SessionPage {
    data: RoomSession[];
    meta: { current_page: number; per_page: number; total: number; last_page: number };
}

export interface ListSessionsParams {
    room?: string;
    status?: 'live' | 'ended';
    /** First UTC day, YYYY-MM-DD. */
    from?: string;
    /** Last UTC day, YYYY-MM-DD. */
    to?: string;
    page?: number;
    per_page?: number;
}

interface Minutes {
    participant_minutes: number;
    video_participant_minutes: number;
    /** Minutes voice agents spent in rooms; not part of `participant_minutes`. */
    agent_minutes?: number;
    peak_participants: number;
}

export interface Usage {
    from: string;
    to: string;
    totals: Minutes & { rooms: number };
    days: (Minutes & { date: string; rooms: number })[];
    services: (Minutes & { service: ServiceName; label: string; rooms: number })[];
    rooms: (Minutes & { room: string; service: ServiceName; days: number })[];
}

export interface Subscription {
    status: string;
    started_at: string | null;
    trial_ends_at: string | null;
    plan: {
        code: string;
        name: string;
        monthly_price_cents: number;
        included_minutes: number;
        overage_per_1000_cents: number;
        hard_cap: boolean;
    };
    period: {
        from: string;
        to: string;
        participant_minutes: number;
        remaining_included_minutes: number;
        overage_minutes: number;
        estimated_total_cents: number;
    };
}

export type CallState = 'ringing' | 'accepted' | 'ended' | 'declined' | 'busy' | 'missed' | 'cancelled' | 'failed';

export interface CallParticipant {
    identity: string;
    name: string | null;
    is_caller: boolean;
    status: 'ringing' | 'accepted' | 'declined' | 'busy' | 'missed' | 'cancelled' | 'left';
    responded_at: string | null;
    joined_at: string | null;
    left_at: string | null;
}

export interface CallEvent {
    seq: number;
    type: 'ringing' | 'accepted' | 'declined' | 'busy' | 'missed' | 'cancelled' | 'joined' | 'left' | 'ended' | 'failed' | (string & {});
    /** Who did it; null for PiShift Live itself (a timeout, the call ending on its own). */
    identity: string | null;
    /** The call's state after this event. */
    state: CallState;
    data: Record<string, unknown>;
    at: string;
}

/** A voice or video call between people of one project. */
export interface Call {
    id: string;
    state: CallState;
    end_reason: string | null;
    video: boolean;
    room: string;
    caller: string;
    answered_by: string | null;
    metadata: Record<string, unknown>;
    ring_timeout_seconds: number;
    ring_expires_at: string;
    seq: number;
    /** The caller first. */
    participants: CallParticipant[];
    /** Only from `calls.get()`. */
    events?: CallEvent[];
    created_at: string;
    accepted_at: string | null;
    ended_at: string | null;
}

/** What the caller's (or the answering callee's) app needs to join the call room. */
export interface CallJoin {
    token: string;
    url: string;
    room: string;
    identity: string;
    expires_at: string;
}

export interface CallWithJoin {
    call: Call;
    /** null when nobody joins (e.g. every callee was busy). */
    join: CallJoin | null;
}

export interface CallPerson {
    identity: string;
    name?: string | null;
}

export interface StartCallParams {
    caller: CallPerson;
    /** 1 to 7 people. */
    callees: CallPerson[];
    video?: boolean;
    /** Your own data, up to 4 KB of JSON. */
    metadata?: Record<string, unknown>;
    /** Seconds to ring, 10 to 120 (default 45). */
    ring_timeout?: number;
    /** Seconds the caller's join token is valid. */
    ttl?: number;
    /** A retry with the same key returns the first call instead of ringing again. */
    idempotencyKey?: string;
}

export interface ListCallsParams {
    /** A state, or "live" (ringing or talking) or "ended" (over). */
    state?: CallState | 'live' | 'ended';
    /** Only calls this person was in. */
    identity?: string;
    /** First UTC day, YYYY-MM-DD. */
    from?: string;
    /** Last UTC day, YYYY-MM-DD. */
    to?: string;
    page?: number;
    per_page?: number;
}

export interface CallPage {
    data: Call[];
    meta: { current_page: number; per_page: number; total: number; last_page: number };
}

/**
 * A ready push for the phones, on call.ringing (ring) and on call.accepted,
 * call.cancelled and call.missed (stop ringing). Send it with your own FCM and
 * APNs credentials to every device of each identity in `to`.
 */
export interface CallPush {
    to: string[];
    /** The call details, as strings (FCM data values must be strings). */
    data: Record<string, string>;
    /** FCM HTTP v1 message fields to merge in (add the token). */
    fcm: { data: Record<string, string>; android: { priority: 'high'; ttl: string } };
    /** APNs request headers and payload: a VoIP push to ring, a background push to stop. */
    apns: { headers: Record<string, string>; payload: Record<string, unknown> };
}

export type CallWebhookEventName =
    | 'call.ringing'
    | 'call.accepted'
    | 'call.declined'
    | 'call.busy'
    | 'call.missed'
    | 'call.cancelled'
    | 'call.ended'
    | 'call.failed';

/** A call webhook: sent right after the change, retried until the ring ends. */
export interface CallWebhookEvent {
    /** `call_{call id}_{seq}`: the same for every retry. */
    id: string;
    event: CallWebhookEventName;
    created_at: string;
    project: string;
    /** Ignore events with a seq you have already passed. */
    seq: number;
    /** Who did it; null for PiShift Live itself. */
    identity: string | null;
    reason: string | null;
    call: Call;
    push?: CallPush;
}

export type WebhookEventName =
    | 'room_started'
    | 'room_finished'
    | 'participant_joined'
    | 'participant_left'
    | 'participant_connection_aborted'
    | 'track_published'
    | 'track_unpublished'
    | 'ping'
    | CallWebhookEventName
    | StageWebhookEventName
    | LiveWebhookEventName
    | AudioRoomWebhookEventName
    | MeetingWebhookEventName
    | AgentWebhookEventName
    | (string & {});

export interface WebhookEvent {
    id: string;
    event: WebhookEventName;
    created_at: string;
    project: string;
    room?: { name: string; sid: string | null };
    participant?: {
        identity: string;
        name?: string;
        sid: string;
        role?: string;
        attributes?: Record<string, string>;
        disconnect_reason?: string;
    };
    track?: { sid: string | null; type: string; source: string; muted: boolean };
    /** room_finished only. */
    room_end_reason?: string;
    close_reason?: string;
    /** Call events only: see CallWebhookEvent and isCallEvent(). */
    seq?: number;
    identity?: string | null;
    reason?: string | null;
    call?: Call;
    push?: CallPush;
    /** Stage events only (their `room` is the room's name, a string): see StageWebhookEvent and isStageEvent(). */
    seat?: number | null;
    by?: string;
    /** Live events only: see LiveWebhookEvent and isLiveEvent(). */
    live?: Live;
    /** Audio room events only: see AudioRoomWebhookEvent and isAudioRoomEvent(). */
    audio_room?: AudioRoom;
    /** Meeting events only (their `participant` is a MeetingParticipant): see MeetingWebhookEvent and isMeetingEvent(). */
    meeting?: Meeting;
    /** Agent events only (their `participant` is who the agent talks to): see AgentWebhookEvent and isAgentEvent(). */
    agent?: Agent;
}

/** `meta` of every paged list. */
export interface PageMeta {
    current_page: number;
    per_page: number;
    total: number;
    last_page: number;
}

/** A host of a live, an audio room or a meeting. */
export interface Host {
    identity: string;
    name: string | null;
}

/** Who to give a way in, and for how long. */
export interface JoinParams {
    identity: string;
    name?: string | null;
    /** Seconds the token is valid for joining (60–21600). */
    ttl?: number;
}

// ---------------------------------------------------------------- Stage

/** What people on stage may publish. */
export type StageSource = 'microphone' | 'camera' | 'screen_share';

/** One person's place on a room's stage. */
export interface StageMember {
    identity: string;
    status: 'audience' | 'invited' | 'on_stage';
    seat: number | null;
    hand_raised_at: string | null;
    invited_at: string | null;
    on_stage_at: string | null;
}

/**
 * Who is on a room's stage (may publish), who is invited, and raised hands.
 * Apps see the same live in each participant's attributes (`stage`, `seat`, `hand`).
 */
export interface Stage {
    room: string;
    /** Numbered seats, or null for an open stage. */
    seats: number | null;
    locked_seats: number[];
    sources: StageSource[];
    /** By seat, then by when they came up. */
    on_stage: StageMember[];
    invited: StageMember[];
    /** In the order the hands went up. */
    hands: StageMember[];
}

export interface UpdateStageParams {
    /** 1 to 50 numbered seats, or null for an open stage. */
    seats?: number | null;
    /** What people on stage may publish; applies to everyone already up. */
    sources?: StageSource[];
}

export interface StageSeatOptions {
    /** A seat on a stage with seats; the lowest free seat when left out. */
    seat?: number | null;
}

// ---------------------------------------------------------------- Lives

export type LiveState = 'waiting' | 'live' | 'ended';

/** A live stream: one host broadcasting to an audience. */
export interface Live {
    id: string;
    /** The live's room, for the stage API (co-hosts) and the rooms API. */
    room: string;
    state: LiveState;
    end_reason: 'ended' | 'room_closed' | 'host_never_joined' | null;
    host: Host;
    title: string | null;
    metadata: Record<string, unknown> | null;
    chat: boolean;
    /** Connected now, the host not counted. */
    viewers: number;
    peak_viewers: number;
    /** Different people who watched. */
    total_viewers: number;
    duration_seconds: number | null;
    created_at: string;
    started_at: string | null;
    ended_at: string | null;
}

/** Connect to `url` with `token`. */
export interface LiveJoin {
    token: string;
    url: string;
    room: string;
    identity: string;
    role: 'host' | 'viewer';
    expires_at: string;
}

export interface LiveWithJoin {
    live: Live;
    /** null when the live is already over (e.g. a retry of an ended live). */
    join: LiveJoin | null;
}

export interface StartLiveParams {
    host: { identity: string; name?: string | null };
    title?: string | null;
    /** Your own data, up to 4 KB of JSON. */
    metadata?: Record<string, unknown> | null;
    /** Whether viewers may send data messages (default true). */
    chat?: boolean;
    /** Seconds the host's token is valid for joining. */
    ttl?: number;
    /** A retry with the same key returns the first live instead of starting another. */
    idempotencyKey?: string;
}

export interface ListLivesParams {
    /** A state, or "open" (waiting or on air). */
    state?: LiveState | 'open';
    host?: string;
    from?: string;
    to?: string;
    page?: number;
    per_page?: number;
}

export interface LivePage {
    data: Live[];
    meta: PageMeta;
}

// ---------------------------------------------------------------- Audio rooms

export type AudioRoomState = 'waiting' | 'open' | 'closed';

/** An audio-only room: a host, speakers on numbered seats, and listeners. */
export interface AudioRoom {
    id: string;
    /** The room's name, for the stage API (hands, seats, speakers) and the rooms API. */
    room: string;
    state: AudioRoomState;
    close_reason: 'closed' | 'room_closed' | 'host_never_joined' | null;
    host: Host;
    title: string | null;
    metadata: Record<string, unknown> | null;
    chat: boolean;
    /** Seats for speakers besides the host (null once closed). */
    seats: number | null;
    locked_seats: number[];
    /** Connected now and speaking (the host and whoever is on stage). */
    speakers: number;
    listeners: number;
    peak_speakers: number;
    peak_listeners: number;
    duration_seconds: number | null;
    created_at: string;
    opened_at: string | null;
    closed_at: string | null;
}

/** Connect to `url` with `token`. */
export interface AudioRoomJoin {
    token: string;
    url: string;
    room: string;
    identity: string;
    role: 'host' | 'listener';
    expires_at: string;
}

export interface AudioRoomWithJoin {
    audioRoom: AudioRoom;
    /** null when the room is already closed (e.g. a retry of a closed room). */
    join: AudioRoomJoin | null;
}

export interface OpenAudioRoomParams {
    host: { identity: string; name?: string | null };
    title?: string | null;
    /** Your own data, up to 4 KB of JSON. */
    metadata?: Record<string, unknown> | null;
    /** Whether listeners may send data messages (default true). */
    chat?: boolean;
    /** Seats for speakers besides the host, 1 to 50 (default 8). */
    seats?: number;
    /** Seconds the host's token is valid for joining. */
    ttl?: number;
    /** A retry with the same key returns the first room instead of opening another. */
    idempotencyKey?: string;
}

export interface ListAudioRoomsParams {
    /** A state, or "active" (waiting or open). */
    state?: AudioRoomState | 'active';
    host?: string;
    from?: string;
    to?: string;
    page?: number;
    per_page?: number;
}

export interface AudioRoomPage {
    data: AudioRoom[];
    meta: PageMeta;
}

export interface AudioRoomMute {
    identity: string;
    track_sid: string;
    muted: boolean;
}

// ---------------------------------------------------------------- Meetings

export type MeetingState = 'scheduled' | 'live' | 'ended' | 'cancelled';

/** A scheduled meeting or class in its own room, with an optional lobby and passcode. */
export interface Meeting {
    id: string;
    /** The meeting's room, `meeting_{id}`. */
    room: string;
    title: string | null;
    state: MeetingState;
    end_reason: 'ended' | 'room_closed' | 'time_up' | 'nobody_came' | 'cancelled' | null;
    host: Host;
    starts_at: string;
    duration_minutes: number;
    /** People other than the host may join from here. */
    join_opens_at: string;
    /** Nobody may join after this; the meeting ends. */
    join_closes_at: string;
    has_passcode: boolean;
    lobby: boolean;
    screen_share: 'everyone' | 'host';
    metadata: Record<string, unknown> | null;
    /** Connected now, not counting the lobby. */
    participants: number;
    peak_participants: number;
    duration_seconds: number;
    created_at: string;
    started_at: string | null;
    ended_at: string | null;
}

export type MeetingParticipantStatus = 'waiting' | 'admitted' | 'denied' | 'removed';

/** Someone other than the host who asked to join, and the host's decision. */
export interface MeetingParticipant {
    identity: string;
    name: string | null;
    status: MeetingParticipantStatus;
    asked_at: string;
    decided_at: string | null;
}

/** Connect to `url` with `token`. `waiting` sees and hears nothing until admitted. */
export interface MeetingJoin {
    token: string;
    url: string;
    room: string;
    identity: string;
    role: 'host' | 'participant' | 'waiting';
    expires_at: string;
}

export interface MeetingWithJoin {
    meeting: Meeting;
    join: MeetingJoin;
}

export interface MeetingSettings {
    title?: string | null;
    /** ISO 8601; defaults to now. Within a day ago and a year ahead. */
    starts_at?: string | null;
    /** 5 to 1440 (default 60). */
    duration_minutes?: number;
    /** 4 to 64 characters, stored hashed; null removes it. */
    passcode?: string | null;
    /** People other than the host wait until the host admits them. */
    lobby?: boolean;
    screen_share?: 'everyone' | 'host';
    /** Your own data, up to 4 KB of JSON. */
    metadata?: Record<string, unknown> | null;
}

export interface ScheduleMeetingParams extends MeetingSettings {
    host: { identity: string; name?: string | null };
    /** A retry with the same key returns the first meeting instead of scheduling another. */
    idempotencyKey?: string;
}

export type UpdateMeetingParams = MeetingSettings;

export interface JoinMeetingParams extends JoinParams {
    /** Needed by everyone but the host when the meeting has one. */
    passcode?: string | null;
}

export interface ListMeetingsParams {
    /** A state, or "open" (scheduled or live). */
    state?: MeetingState | 'open';
    host?: string;
    /** Starting on or after this UTC day. */
    from?: string;
    /** Starting on or before this UTC day. */
    to?: string;
    page?: number;
    per_page?: number;
}

export interface MeetingPage {
    data: Meeting[];
    meta: PageMeta;
}

/** A voice agent in one room. */
export interface Agent {
    /** This agent in this room; its participant has it as the attribute `agent_id`. */
    id: string;
    /** The agent's key in the console, e.g. `support`. */
    agent: string;
    room: string;
    /** `waiting` for someone to join, `starting`, `active` in the room, `ended`, or `failed` (never got in: see `error`). */
    status: 'waiting' | 'starting' | 'active' | 'ended' | 'failed' | (string & {});
    /** Its identity in the room, once there. */
    identity: string | null;
    end_reason: 'removed' | 'handed_over' | 'room_closed' | 'left' | (string & {}) | null;
    error: string | null;
    created_at: string;
    started_at: string | null;
    /** When it asked for a person to take over. */
    handed_over_at: string | null;
    ended_at: string | null;
}

// ---------------------------------------------------------------- Typed webhooks

interface WebhookBase<E extends string> {
    /** The same for every retry: use it to drop duplicates. */
    id: string;
    event: E;
    created_at: string;
    project: string;
}

export type RoomWebhookEventName =
    | 'room_started'
    | 'room_finished'
    | 'participant_joined'
    | 'participant_left'
    | 'participant_connection_aborted'
    | 'track_published'
    | 'track_unpublished'
    | 'ping';

/** A room event from the media server (and the console's ping). */
export interface RoomWebhookEvent extends WebhookBase<RoomWebhookEventName> {
    room?: { name: string; sid: string | null };
    room_end_reason?: string;
    close_reason?: string;
    participant?: {
        identity: string;
        name?: string;
        sid: string;
        role?: string;
        attributes?: Record<string, string>;
        disconnect_reason?: string;
    };
    track?: { sid: string | null; type: string; source: string; muted: boolean };
}

export type StageWebhookEventName =
    | 'stage.hand_raised'
    | 'stage.hand_lowered'
    | 'stage.invited'
    | 'stage.invite_refused'
    | 'stage.invite_cancelled'
    | 'stage.joined'
    | 'stage.left';

/** `reason` for each stage event. */
export interface StageWebhookReasons {
    'stage.hand_raised': null;
    'stage.hand_lowered': 'lowered' | 'disconnected';
    'stage.invited': null;
    'stage.invite_refused': null;
    'stage.invite_cancelled': 'cancelled' | 'disconnected';
    /** `moved` when someone already up changed seats. */
    'stage.joined': 'moved' | null;
    'stage.left': 'sent_back' | 'left_stage' | 'disconnected';
}

interface StageEvent<E extends StageWebhookEventName> extends WebhookBase<E> {
    /** The room's name. */
    room: string;
    identity: string;
    seat: number | null;
    /** `app` when your backend made the change, otherwise the participant who did. */
    by: 'app' | (string & {});
    reason: StageWebhookReasons[E] | (string & {});
}

export type StageHandRaisedEvent = StageEvent<'stage.hand_raised'>;
export type StageHandLoweredEvent = StageEvent<'stage.hand_lowered'>;
export type StageInvitedEvent = StageEvent<'stage.invited'>;
export type StageInviteRefusedEvent = StageEvent<'stage.invite_refused'>;
export type StageInviteCancelledEvent = StageEvent<'stage.invite_cancelled'>;
export type StageJoinedEvent = StageEvent<'stage.joined'>;
export type StageLeftEvent = StageEvent<'stage.left'>;

/** A change on a room's stage; switch on `event` to narrow. */
export type StageWebhookEvent =
    | StageHandRaisedEvent
    | StageHandLoweredEvent
    | StageInvitedEvent
    | StageInviteRefusedEvent
    | StageInviteCancelledEvent
    | StageJoinedEvent
    | StageLeftEvent;

export type LiveWebhookEventName = 'live.started' | 'live.ended';

interface LiveEvent<E extends LiveWebhookEventName> extends WebhookBase<E> {
    live: Live;
}

/** The host connected for the first time. */
export type LiveStartedEvent = LiveEvent<'live.started'>;
/** `live.end_reason` says why; carries the duration and viewer counts. */
export type LiveEndedEvent = LiveEvent<'live.ended'>;
export type LiveWebhookEvent = LiveStartedEvent | LiveEndedEvent;

export type AudioRoomWebhookEventName = 'audio_room.opened' | 'audio_room.closed';

interface AudioRoomEvent<E extends AudioRoomWebhookEventName> extends WebhookBase<E> {
    audio_room: AudioRoom;
}

/** The host connected for the first time. */
export type AudioRoomOpenedEvent = AudioRoomEvent<'audio_room.opened'>;
/** `audio_room.close_reason` says why; carries the duration and peak counts. */
export type AudioRoomClosedEvent = AudioRoomEvent<'audio_room.closed'>;
export type AudioRoomWebhookEvent = AudioRoomOpenedEvent | AudioRoomClosedEvent;

export type MeetingWebhookEventName =
    | 'meeting.started'
    | 'meeting.ended'
    | 'meeting.participant_waiting'
    | 'meeting.participant_admitted'
    | 'meeting.participant_denied';

interface MeetingEvent<E extends MeetingWebhookEventName> extends WebhookBase<E> {
    meeting: Meeting;
}

interface MeetingParticipantEvent<E extends MeetingWebhookEventName> extends MeetingEvent<E> {
    participant: MeetingParticipant;
}

/** The first person (not waiting in the lobby) connected. */
export type MeetingStartedEvent = MeetingEvent<'meeting.started'>;
/** `meeting.end_reason` says why; carries the duration and peak participants. */
export type MeetingEndedEvent = MeetingEvent<'meeting.ended'>;
/** Someone connected and waits in the lobby: admit or deny them. */
export type MeetingParticipantWaitingEvent = MeetingParticipantEvent<'meeting.participant_waiting'>;
export type MeetingParticipantAdmittedEvent = MeetingParticipantEvent<'meeting.participant_admitted'>;
export type MeetingParticipantDeniedEvent = MeetingParticipantEvent<'meeting.participant_denied'>;
export type MeetingWebhookEvent =
    | MeetingStartedEvent
    | MeetingEndedEvent
    | MeetingParticipantWaitingEvent
    | MeetingParticipantAdmittedEvent
    | MeetingParticipantDeniedEvent;

export type AgentWebhookEventName = 'agent.started' | 'agent.action' | 'agent.handover' | 'agent.ended' | 'agent.transcript';

interface AgentEvent<E extends AgentWebhookEventName> extends WebhookBase<E> {
    agent: Agent;
    /** Who the agent talks to, checked against the room; null when that isn't sure. */
    participant?: { identity: string } | null;
}

export type AgentStartedEvent = AgentEvent<'agent.started'>;
/** Sent to the agent's actions URL: answer with JSON within 6 seconds. */
export interface AgentActionEvent extends AgentEvent<'agent.action'> {
    action: string;
    /** What the person said: check it against `participant.identity`. */
    arguments: Record<string, string | number | boolean>;
}
export interface AgentHandoverEvent extends AgentEvent<'agent.handover'> {
    /** Why it asks for a person, in the agent's own words. */
    reason: string | null;
    /** What the agent does next. */
    after: 'leave' | 'quiet' | (string & {});
}
/** Also sent when it never got in: then `agent.status` is `failed`. */
export type AgentEndedEvent = AgentEvent<'agent.ended'>;
/** What was said. PiShift Live keeps no copy and sends it once. */
export interface AgentTranscriptEvent extends AgentEvent<'agent.transcript'> {
    summary: string | null;
    messages: { role: 'person' | 'agent'; text: string; at: string; interrupted: boolean }[];
}
export type AgentWebhookEvent = AgentStartedEvent | AgentActionEvent | AgentHandoverEvent | AgentEndedEvent | AgentTranscriptEvent;

/**
 * Every webhook this version knows, discriminated by `event`:
 *
 *   const event = verifyWebhook<PiShiftWebhookEvent>(body, signature, secret);
 *   switch (event.event) { case 'stage.joined': event.seat; break; case 'meeting.participant_waiting': event.participant.identity; }
 *
 * Newer events this version doesn't know may still arrive: keep a default branch.
 */
export type PiShiftWebhookEvent =
    | RoomWebhookEvent
    | CallWebhookEvent
    | StageWebhookEvent
    | LiveWebhookEvent
    | AudioRoomWebhookEvent
    | MeetingWebhookEvent
    | AgentWebhookEvent;
