import { PiShiftLive, type FetchLike } from '../src/index.js';

export interface Call {
    url: URL;
    method: string;
    headers: Record<string, string>;
    body: unknown;
}

/** A client whose fetch answers from a queue of responses, recording each call. */
export function mockClient(...responses: (Response | Error)[]) {
    const calls: Call[] = [];
    const fetch: FetchLike = async (input, init) => {
        calls.push({
            url: new URL(input),
            method: init.method ?? 'GET',
            headers: init.headers as Record<string, string>,
            body: init.body ? JSON.parse(String(init.body)) : undefined,
        });
        const next = responses.shift();
        if (!next) throw new Error('No mocked response left');
        if (next instanceof Error) throw next;
        return next;
    };

    return { live: new PiShiftLive({ apiKey: 'plk_test_key', baseUrl: 'https://live.test/', fetch }), calls, last: () => calls[calls.length - 1]! };
}

export const json = (status: number, body: unknown) =>
    new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
