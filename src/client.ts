import { Http, type FetchLike } from './http.js';
import type {
    CreateTokenParams,
    ListSessionsParams,
    Participant,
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
