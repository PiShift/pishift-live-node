import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { PiShiftLive, signWebhook, verifyWebhook, type FetchLike, type PiShiftWebhookEvent } from '../src/index.js';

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

type Example = Record<string, unknown>;
let webhookSpec: Record<string, { post: { requestBody: { content: { 'application/json': { example: Example } } } } }> | null = null;

/** The documented example body of a webhook, from the OpenAPI fixture. */
export function webhookExample(name: string): Example {
    webhookSpec ??= (parse(readFileSync(new URL('./fixtures/openapi.yaml', import.meta.url), 'utf8')) as { webhooks: NonNullable<typeof webhookSpec> }).webhooks;
    const hook = webhookSpec[name];
    if (!hook) throw new Error(`No webhook ${name} in the spec`);
    return hook.post.requestBody.content['application/json'].example;
}

/** Webhook names in the spec starting with `prefix`. */
export function webhookNames(prefix: string): string[] {
    webhookExample('ping');
    return Object.keys(webhookSpec!).filter((n) => n.startsWith(prefix));
}

/** Signs a body like the server and verifies it, as a backend would. */
export function deliver<T extends { event: string } = PiShiftWebhookEvent>(body: unknown): T {
    const raw = JSON.stringify(body);
    const t = Math.floor(Date.now() / 1000);
    return verifyWebhook<T>(raw, `t=${t},v1=${signWebhook(raw, t, 'whsec_x')}`, 'whsec_x');
}
