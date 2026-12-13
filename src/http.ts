import { ConnectionError, errorForStatus } from './errors.js';

export const VERSION = '1.2.0';

export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export interface HttpOptions {
    apiKey: string;
    baseUrl: string;
    timeoutMs: number;
    fetch: FetchLike;
}

type Query = Record<string, string | number | undefined | null>;

/** Sends authenticated JSON requests and turns API errors into typed errors. */
export class Http {
    constructor(private readonly options: HttpOptions) {}

    async request<T>(method: string, path: string, query: Query = {}, body?: unknown, extraHeaders: Record<string, string> = {}): Promise<T> {
        const params = new URLSearchParams();
        for (const [key, value] of Object.entries(query)) {
            if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
        }
        const qs = params.toString();
        const url = this.options.baseUrl.replace(/\/+$/, '') + path + (qs ? `?${qs}` : '');

        const headers: Record<string, string> = {
            Authorization: `Bearer ${this.options.apiKey}`,
            Accept: 'application/json',
            'User-Agent': `pishift-live-node/${VERSION}`,
            ...extraHeaders,
        };
        if (body !== undefined) headers['Content-Type'] = 'application/json';

        let response: Response;
        try {
            response = await this.options.fetch(url, {
                method,
                headers,
                body: body === undefined ? undefined : JSON.stringify(body),
                signal: AbortSignal.timeout(this.options.timeoutMs),
            });
        } catch (error) {
            const reason = error instanceof Error ? error.message : String(error);
            throw new ConnectionError(`Could not reach PiShift Live: ${reason}`, 'connection_failed', 0, {}, { cause: error });
        }

        const text = await response.text();
        let json: unknown = null;
        if (text !== '') {
            try {
                json = JSON.parse(text);
            } catch {
                json = null;
            }
        }

        if (response.ok) return json as T;

        const error = (json as { error?: { code?: unknown; message?: unknown; fields?: unknown } } | null)?.error ?? {};
        const code = typeof error.code === 'string' ? error.code : `http_${response.status}`;
        const message = typeof error.message === 'string' ? error.message : `PiShift Live returned HTTP ${response.status}.`;
        const fields = error.fields && typeof error.fields === 'object' ? (error.fields as Record<string, string[]>) : {};
        const ErrorClass = errorForStatus(response.status);

        throw new ErrorClass(message, code, response.status, fields);
    }
}
