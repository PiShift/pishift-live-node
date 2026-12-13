/** Shapes returned by the PiShift Live API (snake_case, as the API sends them). */

export type ServiceName = 'rooms' | 'calls' | (string & {});

export interface Token {
    token: string;
    url: string;
    room: string;
    identity: string;
    role: string;
    service: ServiceName;
    expires_at: string;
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

export type WebhookEventName =
    | 'room_started'
    | 'room_finished'
    | 'participant_joined'
    | 'participant_left'
    | 'participant_connection_aborted'
    | 'track_published'
    | 'track_unpublished'
    | 'ping'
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
}
