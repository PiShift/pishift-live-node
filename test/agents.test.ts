import { describe, expect, it } from 'vitest';
import { ConflictError, isAgentEvent, RateLimitError, ServerError, ValidationError, type AgentActionEvent, type PiShiftWebhookEvent } from '../src/index.js';
import { deliver, json, mockClient, webhookExample, webhookNames } from './helpers.js';

const ID = '01kc4q1m2n3b4v5c6x7z8a9s0d';

const agent = (status = 'starting', extra: Record<string, unknown> = {}) => ({
    id: ID,
    agent: 'support',
    room: 'support-8841',
    status,
    identity: null,
    end_reason: null,
    error: null,
    created_at: '2026-12-24T09:00:00+00:00',
    started_at: null,
    handed_over_at: null,
    ended_at: null,
    ...extra,
});

describe('agents', () => {
    it('a token asks for an agent and says how it is', async () => {
        const { live, last } = mockClient(json(201, { data: { token: 'jwt', url: 'wss://media.test', agent: agent('waiting') } }));

        const token = await live.tokens.create({ room: 'support-8841', identity: 'customer-42', role: 'speaker', agent: 'support' });

        expect(last().body).toEqual({ room: 'support-8841', identity: 'customer-42', role: 'speaker', agent: 'support' });
        expect(token.agent?.status).toBe('waiting');
    });

    it('start, stop and list', async () => {
        const { live, last } = mockClient(
            json(201, { data: agent() }),
            json(200, { data: agent('ended', { end_reason: 'removed' }) }),
            json(200, { data: [agent('active', { identity: 'agent-AJ_1' })] }),
        );

        expect((await live.agents.start('support/8841', 'support')).id).toBe(ID);
        expect([last().method, last().url.pathname, last().body]).toEqual(['POST', '/api/v1/rooms/support%2F8841/agents', { agent: 'support' }]);

        expect((await live.agents.stop('support-8841', ID)).end_reason).toBe('removed');
        expect([last().method, last().url.pathname]).toEqual(['DELETE', `/api/v1/rooms/support-8841/agents/${ID}`]);

        expect((await live.agents.list('support-8841'))[0]!.identity).toBe('agent-AJ_1');
        expect([last().method, last().url.pathname]).toEqual(['GET', '/api/v1/rooms/support-8841/agents']);
    });

    it('refusals are typed', async () => {
        for (const [status, code, type] of [
            [409, 'agent_already_in_room', ConflictError],
            [422, 'unknown_agent', ValidationError],
            [429, 'too_many_agents', RateLimitError],
            [503, 'agent_unavailable', ServerError],
        ] as const) {
            const { live } = mockClient(json(status, { error: { code, message: 'No.' } }));
            const error = await live.agents.start('r', 'support').catch((e: unknown) => e);
            expect(error).toBeInstanceOf(type);
            expect(error).toMatchObject({ code, status });
        }
    });
});

describe('agent webhooks', () => {
    it('every documented agent webhook verifies and narrows to an agent event', () => {
        const names = webhookNames('agent.');
        expect(names.sort()).toEqual(['agent.action', 'agent.ended', 'agent.handover', 'agent.started', 'agent.transcript']);

        for (const name of names) {
            const event = deliver(webhookExample(name));
            expect(isAgentEvent(event), name).toBe(true);
            if (isAgentEvent(event)) expect(event.agent.id).toBe(ID);
        }
        expect(isAgentEvent(deliver(webhookExample('live.started')))).toBe(false);
    });

    it('an action says who asks and what they said', () => {
        const event = deliver<AgentActionEvent>(webhookExample('agent.action'));
        expect([event.action, event.arguments.order_number, event.participant?.identity]).toEqual(['order_status', '4512', 'customer-42']);
    });

    it('the transcript carries the summary and each message', () => {
        const event = deliver<PiShiftWebhookEvent>(webhookExample('agent.transcript'));
        if (event.event !== 'agent.transcript') throw new Error('expected agent.transcript');
        expect(event.summary).toBeTruthy();
        expect(event.messages[0]).toMatchObject({ role: expect.stringMatching(/agent|person/), interrupted: false });
    });
});
