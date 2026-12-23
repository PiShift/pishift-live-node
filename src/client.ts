import { Http, type FetchLike } from './http.js';
import type {
    Agent,
    AudioRoom,
    AudioRoomJoin,
    AudioRoomMute,
    AudioRoomPage,
    AudioRoomWithJoin,
    Call,
    CallPage,
    CallWithJoin,
    CallJoin,
    CreateTokenParams,
    JoinMeetingParams,
    JoinParams,
    ListAudioRoomsParams,
    ListCallsParams,
    ListLivesParams,
    ListMeetingsParams,
    Live,
    LiveJoin,
    LivePage,
    LiveWithJoin,
    Meeting,
    MeetingJoin,
    MeetingPage,
    MeetingParticipant,
    MeetingParticipantStatus,
    MeetingWithJoin,
    OpenAudioRoomParams,
    ScheduleMeetingParams,
    Stage,
    StageMember,
    StageSeatOptions,
    StartLiveParams,
    UpdateMeetingParams,
    UpdateStageParams,
    ListSessionsParams,
    Participant,
    StartCallParams,
    Project,
    Room,
    RoomSession,
    SessionPage,
    Subscription,
    Token,
    Usage,
} from './types.js';

export const DEFAULT_URL = 'https://api.live.pishift.co';

export interface ClientOptions {
    /** The project's API key (plk_…). Server-side only: never ship it in an app. */
    apiKey: string;
    baseUrl?: string;
    /** Request timeout in milliseconds (default 10 000). */
    timeoutMs?: number;
    /** A fetch implementation (defaults to the global one). */
    fetch?: FetchLike;
}

type Data<T> = { data: T };

const seg = encodeURIComponent;

/** Splits the idempotency key off a create request into its header. */
function idempotent<P extends { idempotencyKey?: string }>(params: P): [Omit<P, 'idempotencyKey'>, Record<string, string>] {
    const { idempotencyKey, ...body } = params;
    return [body, idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}];
}

export class Tokens {
    constructor(private readonly http: Http) {}

    /** A short-lived token for one person in one room. */
    async create(params: CreateTokenParams): Promise<Token> {
        return (await this.http.request<Data<Token>>('POST', '/api/v1/tokens', {}, params)).data;
    }
}

export class Rooms {
    constructor(private readonly http: Http) {}

    /** The project's live rooms. */
    async list(): Promise<Room[]> {
        return (await this.http.request<Data<Room[]>>('GET', '/api/v1/rooms')).data;
    }

    /** Closes the room and disconnects everyone. */
    async delete(room: string): Promise<void> {
        await this.http.request('DELETE', `/api/v1/rooms/${seg(room)}`);
    }

    /** Sets the room's metadata; every participant receives it live. */
    async updateMetadata(room: string, metadata: string | null): Promise<Room> {
        return (await this.http.request<Data<Room>>('PATCH', `/api/v1/rooms/${seg(room)}`, {}, { metadata })).data;
    }

    /** Sends a data message to everyone in the room, or only to some identities. */
    async sendData(room: string, payload: string, options: { topic?: string; identities?: string[] } = {}): Promise<void> {
        await this.http.request('POST', `/api/v1/rooms/${seg(room)}/data`, {}, { payload, ...options });
    }

    /** People connected now. */
    async participants(room: string): Promise<Participant[]> {
        return (await this.http.request<Data<Participant[]>>('GET', `/api/v1/rooms/${seg(room)}/participants`)).data;
    }

    /** Disconnects someone; stop issuing them tokens too. */
    async removeParticipant(room: string, identity: string): Promise<void> {
        await this.http.request('DELETE', `/api/v1/rooms/${seg(room)}/participants/${seg(identity)}`);
    }

    /** Moves someone to another of the project's roles; the permissions apply live. */
    async updateRole(room: string, identity: string, role: string): Promise<Participant> {
        return (await this.http.request<Data<Participant>>('PUT', `/api/v1/rooms/${seg(room)}/participants/${seg(identity)}/role`, {}, { role })).data;
    }

    /** Mutes or unmutes one of someone's tracks. */
    async mute(room: string, identity: string, trackSid: string, muted = true): Promise<boolean> {
        const res = await this.http.request<Data<{ muted: boolean }>>('POST', `/api/v1/rooms/${seg(room)}/participants/${seg(identity)}/mute`, {}, { track_sid: trackSid, muted });
        return res.data.muted;
    }
}

export class Sessions {
    constructor(private readonly http: Http) {}

    /** Room sessions, newest first. */
    async list(params: ListSessionsParams = {}): Promise<SessionPage> {
        return this.http.request<SessionPage>('GET', '/api/v1/sessions', { ...params });
    }

    /** One session with every participant's time, leave reason and quality. */
    async get(id: number): Promise<RoomSession> {
        return (await this.http.request<Data<RoomSession>>('GET', `/api/v1/sessions/${id}`)).data;
    }
}

export class UsageApi {
    constructor(private readonly http: Http) {}

    /** Usage per UTC day, service and room; at most 92 days. */
    async get(params: { from?: string; to?: string } = {}): Promise<Usage> {
        return (await this.http.request<Data<Usage>>('GET', '/api/v1/usage', params)).data;
    }
}

type CallResponse = { data: Call; join: CallJoin | null };

const withJoin = (res: CallResponse): CallWithJoin => ({ call: res.data, join: res.join ?? null });

/**
 * Voice and video calls: ring people, and act for them.
 *
 *   const { call, join } = await live.calls.start({ caller: { identity: 'user-17' }, callees: [{ identity: 'user-42' }], video: true });
 *
 * Callees learn of the call from the call.ringing webhook (send its push to their
 * phones); when one answers, `accept()` gives their app its join token.
 */
export class Calls {
    constructor(private readonly http: Http) {}

    /** Starts ringing the callees; the caller's app joins with `join`. */
    async start(params: StartCallParams): Promise<CallWithJoin> {
        const [body, headers] = idempotent(params);
        return withJoin(await this.http.request<CallResponse>('POST', '/api/v1/calls', {}, body, headers));
    }

    /** A callee answers; their app joins with `join`. */
    async accept(callId: string, identity: string): Promise<CallWithJoin> {
        return withJoin(await this.act(callId, 'accept', identity));
    }

    /** A callee says no. A 1:1 call ends as declined. */
    async decline(callId: string, identity: string): Promise<Call> {
        return (await this.act(callId, 'decline', identity)).data;
    }

    /** A callee's app says they are already busy (e.g. in a phone call). */
    async busy(callId: string, identity: string): Promise<Call> {
        return (await this.act(callId, 'busy', identity)).data;
    }

    /** The caller gives up before anyone answers. */
    async cancel(callId: string, identity: string): Promise<Call> {
        return (await this.act(callId, 'cancel', identity)).data;
    }

    /** Someone hangs up: ends the call for everyone (or cancels it while ringing). */
    async end(callId: string, identity: string): Promise<Call> {
        return (await this.act(callId, 'end', identity)).data;
    }

    /** One call, with its events. */
    async get(callId: string): Promise<Call> {
        return (await this.http.request<Data<Call>>('GET', `/api/v1/calls/${seg(callId)}`)).data;
    }

    /** Calls, newest first. */
    async list(params: ListCallsParams = {}): Promise<CallPage> {
        return this.http.request<CallPage>('GET', '/api/v1/calls', { ...params });
    }

    private act(callId: string, action: string, identity: string): Promise<CallResponse> {
        return this.http.request<CallResponse>('POST', `/api/v1/calls/${seg(callId)}/${action}`, {}, { identity });
    }
}

/**
 * A room's stage: who may publish (on stage) and who only watches or listens
 * (the audience), with raised hands, invitations and numbered seats. Works on
 * any room, including a live's or an audio room's `room`.
 *
 *   await live.stage.update('class-17', { seats: 4, sources: ['microphone'] });
 *   await live.stage.bring('class-17', 'student-42');
 *
 * Participants raise their own hands and answer invitations from their app with
 * their participant token; that part of the API is not in this server library.
 */
export class StageApi {
    constructor(private readonly http: Http) {}

    /** Who is on stage, who is invited, and raised hands in the order they went up. */
    async get(room: string): Promise<Stage> {
        return (await this.http.request<Data<Stage>>('GET', this.path(room))).data;
    }

    /** Sets the seats (null for an open stage) and what people on stage may publish. */
    async update(room: string, params: UpdateStageParams): Promise<Stage> {
        return (await this.http.request<Data<Stage>>('PATCH', this.path(room), {}, params)).data;
    }

    /** Nobody can be invited to or brought to a locked seat. */
    async lockSeat(room: string, seat: number): Promise<Stage> {
        return (await this.http.request<Data<Stage>>('POST', this.path(room, `seats/${seat}/lock`))).data;
    }

    /** The seat can be used again. */
    async unlockSeat(room: string, seat: number): Promise<Stage> {
        return (await this.http.request<Data<Stage>>('DELETE', this.path(room, `seats/${seat}/lock`))).data;
    }

    /** Invites someone in the room; their seat is kept until they accept or refuse from their app. */
    async invite(room: string, identity: string, options: StageSeatOptions = {}): Promise<StageMember> {
        return this.member('POST', room, identity, 'invite', options);
    }

    /** Brings someone on stage now (or moves someone already up to `seat`). */
    async bring(room: string, identity: string, options: StageSeatOptions = {}): Promise<StageMember> {
        return this.member('POST', room, identity, 'bring', options);
    }

    /** Sends someone back to the audience, or takes an unanswered invitation back. */
    async sendBack(room: string, identity: string): Promise<StageMember> {
        return this.member('POST', room, identity, 'send-back');
    }

    /** Lowers someone's raised hand; nothing happens if it isn't up. */
    async lowerHand(room: string, identity: string): Promise<StageMember> {
        return this.member('DELETE', room, identity, 'hand');
    }

    private path(room: string, rest?: string): string {
        return `/api/v1/rooms/${seg(room)}/stage${rest ? `/${rest}` : ''}`;
    }

    private async member(method: string, room: string, identity: string, action: string, options?: StageSeatOptions): Promise<StageMember> {
        const body = options && options.seat !== undefined ? { seat: options.seat } : undefined;
        return (await this.http.request<Data<StageMember>>(method, this.path(room, `${seg(identity)}/${action}`), {}, body)).data;
    }
}

/**
 * Live streams: one host broadcasting to an audience.
 *
 *   const { live: stream, join } = await live.lives.start({ host: { identity: 'teacher-3' }, title: 'Maths revision' });
 *   const viewer = await live.lives.join(stream.id, { identity: 'student-42' });
 *
 * Bring viewers on as co-hosts with `live.stage` on the live's `room`.
 */
export class Lives {
    constructor(private readonly http: Http) {}

    /** Starts a live; the host's app joins with `join`. */
    async start(params: StartLiveParams): Promise<LiveWithJoin> {
        const [body, headers] = idempotent(params);
        const res = await this.http.request<{ data: Live; join: LiveJoin | null }>('POST', '/api/v1/lives', {}, body, headers);
        return { live: res.data, join: res.join ?? null };
    }

    /** One live, with its viewer counts. */
    async get(liveId: string): Promise<Live> {
        return (await this.http.request<Data<Live>>('GET', `/api/v1/lives/${seg(liveId)}`)).data;
    }

    /** A way in: the host publishes again, anyone else watches (and chats if allowed). */
    async join(liveId: string, params: JoinParams): Promise<{ live: Live; join: LiveJoin }> {
        const res = await this.http.request<{ data: Live; join: LiveJoin }>('POST', `/api/v1/lives/${seg(liveId)}/join`, {}, params);
        return { live: res.data, join: res.join };
    }

    /** Ends the live for everyone; ending it again changes nothing. */
    async end(liveId: string): Promise<Live> {
        return (await this.http.request<Data<Live>>('POST', `/api/v1/lives/${seg(liveId)}/end`)).data;
    }

    /** Lives, newest first. */
    async list(params: ListLivesParams = {}): Promise<LivePage> {
        return this.http.request<LivePage>('GET', '/api/v1/lives', { ...params });
    }
}

/**
 * Audio-only rooms: a host, speakers on numbered seats, and listeners.
 *
 *   const { audioRoom, join } = await live.audioRooms.open({ host: { identity: 'teacher-3' }, seats: 6 });
 *
 * Listeners raise hands and come up through `live.stage` on the room's `room`.
 */
export class AudioRooms {
    constructor(private readonly http: Http) {}

    /** Opens a room; the host's app joins with `join` (microphone only). */
    async open(params: OpenAudioRoomParams): Promise<AudioRoomWithJoin> {
        const [body, headers] = idempotent(params);
        const res = await this.http.request<{ data: AudioRoom; join: AudioRoomJoin | null }>('POST', '/api/v1/audio-rooms', {}, body, headers);
        return { audioRoom: res.data, join: res.join ?? null };
    }

    /** One room, with its seats and counts. */
    async get(audioRoomId: string): Promise<AudioRoom> {
        return (await this.http.request<Data<AudioRoom>>('GET', `/api/v1/audio-rooms/${seg(audioRoomId)}`)).data;
    }

    /** A way in: the host gets their microphone, anyone else listens until brought on stage. */
    async join(audioRoomId: string, params: JoinParams): Promise<{ audioRoom: AudioRoom; join: AudioRoomJoin }> {
        const res = await this.http.request<{ data: AudioRoom; join: AudioRoomJoin }>('POST', `/api/v1/audio-rooms/${seg(audioRoomId)}/join`, {}, params);
        return { audioRoom: res.data, join: res.join };
    }

    /** Mutes (or unmutes) someone's microphone. They can unmute themselves while on stage. */
    async muteSpeaker(audioRoomId: string, identity: string, muted = true): Promise<AudioRoomMute> {
        return (await this.http.request<Data<AudioRoomMute>>('POST', `/api/v1/audio-rooms/${seg(audioRoomId)}/speakers/${seg(identity)}/mute`, {}, { muted })).data;
    }

    /** Closes the room for everyone; closing it again changes nothing. */
    async close(audioRoomId: string): Promise<AudioRoom> {
        return (await this.http.request<Data<AudioRoom>>('POST', `/api/v1/audio-rooms/${seg(audioRoomId)}/close`)).data;
    }

    /** Audio rooms, newest first. */
    async list(params: ListAudioRoomsParams = {}): Promise<AudioRoomPage> {
        return this.http.request<AudioRoomPage>('GET', '/api/v1/audio-rooms', { ...params });
    }
}

/**
 * Scheduled meetings and classes, with an optional passcode, a lobby and host controls.
 *
 *   const meeting = await live.meetings.schedule({ host: { identity: 'teacher-1' }, starts_at: '2026-12-20T10:00:00Z', lobby: true });
 *   const { join } = await live.meetings.join(meeting.id, { identity: 'student-42', passcode });
 */
export class Meetings {
    constructor(private readonly http: Http) {}

    /** Schedules a meeting in its own room (`meeting_{id}`). */
    async schedule(params: ScheduleMeetingParams): Promise<Meeting> {
        const [body, headers] = idempotent(params);
        return (await this.http.request<Data<Meeting>>('POST', '/api/v1/meetings', {}, body, headers)).data;
    }

    /** One meeting. */
    async get(meetingId: string): Promise<Meeting> {
        return (await this.http.request<Data<Meeting>>('GET', this.path(meetingId))).data;
    }

    /** Changes its settings. A live meeting cannot be moved; turning the lobby off admits everyone waiting. */
    async update(meetingId: string, params: UpdateMeetingParams): Promise<Meeting> {
        return (await this.http.request<Data<Meeting>>('PATCH', this.path(meetingId), {}, params)).data;
    }

    /** Cancels a meeting that has not started. */
    async cancel(meetingId: string): Promise<Meeting> {
        return (await this.http.request<Data<Meeting>>('POST', this.path(meetingId, 'cancel'))).data;
    }

    /** A way in. With the lobby on, people other than the host get `role: waiting` until admitted. */
    async join(meetingId: string, params: JoinMeetingParams): Promise<MeetingWithJoin> {
        const res = await this.http.request<{ data: Meeting; join: MeetingJoin }>('POST', this.path(meetingId, 'join'), {}, params);
        return { meeting: res.data, join: res.join };
    }

    /** Ends the meeting for everyone; ending it again changes nothing. */
    async end(meetingId: string): Promise<Meeting> {
        return (await this.http.request<Data<Meeting>>('POST', this.path(meetingId, 'end'))).data;
    }

    /** Mutes every microphone but the host's; returns how many people were muted. */
    async muteAll(meetingId: string): Promise<number> {
        return (await this.http.request<Data<{ muted_participants: number }>>('POST', this.path(meetingId, 'mute-all'))).data.muted_participants;
    }

    /** Everyone but the host who asked to join, oldest first; `status: 'waiting'` is the lobby. */
    async participants(meetingId: string, params: { status?: MeetingParticipantStatus } = {}): Promise<MeetingParticipant[]> {
        return (await this.http.request<Data<MeetingParticipant[]>>('GET', this.path(meetingId, 'participants'), { ...params })).data;
    }

    /** Lets someone in from the lobby. */
    async admit(meetingId: string, identity: string): Promise<MeetingParticipant> {
        return (await this.http.request<Data<MeetingParticipant>>('POST', this.path(meetingId, `participants/${seg(identity)}/admit`))).data;
    }

    /** Turns someone away: disconnects them and refuses their later joins. */
    async deny(meetingId: string, identity: string): Promise<MeetingParticipant> {
        return (await this.http.request<Data<MeetingParticipant>>('POST', this.path(meetingId, `participants/${seg(identity)}/deny`))).data;
    }

    /** Mutes someone's microphone (they may unmute themselves); returns how many tracks were muted. */
    async mute(meetingId: string, identity: string): Promise<number> {
        return (await this.http.request<Data<{ identity: string; muted_tracks: number }>>('POST', this.path(meetingId, `participants/${seg(identity)}/mute`))).data.muted_tracks;
    }

    /** Disconnects someone; they cannot join this meeting again. */
    async remove(meetingId: string, identity: string): Promise<{ identity: string; status: 'removed' }> {
        return (await this.http.request<Data<{ identity: string; status: 'removed' }>>('DELETE', this.path(meetingId, `participants/${seg(identity)}`))).data;
    }

    /** Meetings, soonest first. */
    async list(params: ListMeetingsParams = {}): Promise<MeetingPage> {
        return this.http.request<MeetingPage>('GET', '/api/v1/meetings', { ...params });
    }

    private path(meetingId: string, rest?: string): string {
        return `/api/v1/meetings/${seg(meetingId)}${rest ? `/${rest}` : ''}`;
    }
}

/**
 * Voice agents in rooms. You describe an agent in the console and name it here by its key.
 *
 *   await live.tokens.create({ room: 'support-8841', identity: 'customer-42', role: 'speaker', agent: 'support' }); // joins with the person
 *   const agent = await live.agents.start('support-8841', 'support'); // or into an open room
 */
export class Agents {
    constructor(private readonly http: Http) {}

    /** The room's latest 50 agents, newest first, those that left included. */
    async list(room: string): Promise<Agent[]> {
        return (await this.http.request<Data<Agent[]>>('GET', this.path(room))).data;
    }

    /** Sends an agent into a room that is already open: `starting`, then `active` (the agent.started webhook). */
    async start(room: string, agent: string): Promise<Agent> {
        return (await this.http.request<Data<Agent>>('POST', this.path(room), {}, { agent })).data;
    }

    /** Takes an agent out, by its `id` in this room; the people stay. Doing it again changes nothing. */
    async stop(room: string, agentId: string): Promise<Agent> {
        return (await this.http.request<Data<Agent>>('DELETE', `${this.path(room)}/${seg(agentId)}`)).data;
    }

    private path(room: string): string {
        return `/api/v1/rooms/${seg(room)}/agents`;
    }
}

/**
 * PiShift Live from a Node backend:
 *
 *   const live = new PiShiftLive({ apiKey: process.env.PISHIFT_LIVE_KEY! });
 *   const { token, url } = await live.tokens.create({ room: 'class-17', identity: 'student-42', role: 'viewer' });
 */
export class PiShiftLive {
    readonly tokens: Tokens;
    readonly rooms: Rooms;
    readonly sessions: Sessions;
    readonly usage: UsageApi;
    readonly calls: Calls;
    readonly stage: StageApi;
    readonly lives: Lives;
    readonly audioRooms: AudioRooms;
    readonly meetings: Meetings;
    readonly agents: Agents;
    private readonly http: Http;

    constructor(options: ClientOptions) {
        if (!options.apiKey) throw new TypeError('A PiShift Live API key is required.');
        const fetchImpl = options.fetch ?? globalThis.fetch?.bind(globalThis);
        if (!fetchImpl) throw new TypeError('No fetch available: use Node 18+ or pass `fetch`.');

        this.http = new Http({
            apiKey: options.apiKey,
            baseUrl: options.baseUrl ?? DEFAULT_URL,
            timeoutMs: options.timeoutMs ?? 10_000,
            fetch: fetchImpl,
        });
        this.tokens = new Tokens(this.http);
        this.rooms = new Rooms(this.http);
        this.sessions = new Sessions(this.http);
        this.usage = new UsageApi(this.http);
        this.calls = new Calls(this.http);
        this.stage = new StageApi(this.http);
        this.lives = new Lives(this.http);
        this.audioRooms = new AudioRooms(this.http);
        this.meetings = new Meetings(this.http);
        this.agents = new Agents(this.http);
    }

    /** The project this key belongs to, with its services, roles and limits. */
    async project(): Promise<Project> {
        return (await this.http.request<Data<Project>>('GET', '/api/v1/project')).data;
    }

    /** The project's plan and this month's usage, or null without a subscription. */
    async subscription(): Promise<Subscription | null> {
        return (await this.http.request<Data<Subscription | null>>('GET', '/api/v1/subscription')).data;
    }
}
