import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import { PiShiftLive } from '../src/index.js';

/** operationId → [resource or null for the client, method]. Refresh the spec with `npm run sync-openapi`. */
const METHODS: Record<string, [string | null, string]> = {
    getProject: [null, 'project'],
    getSubscription: [null, 'subscription'],
    createToken: ['tokens', 'create'],
    listRooms: ['rooms', 'list'],
    deleteRoom: ['rooms', 'delete'],
    updateRoomMetadata: ['rooms', 'updateMetadata'],
    sendRoomData: ['rooms', 'sendData'],
    listParticipants: ['rooms', 'participants'],
    removeParticipant: ['rooms', 'removeParticipant'],
    updateParticipantRole: ['rooms', 'updateRole'],
    muteTrack: ['rooms', 'mute'],
    listSessions: ['sessions', 'list'],
    getSession: ['sessions', 'get'],
    getUsage: ['usage', 'get'],
    listCalls: ['calls', 'list'],
    startCall: ['calls', 'start'],
    getCall: ['calls', 'get'],
    acceptCall: ['calls', 'accept'],
    declineCall: ['calls', 'decline'],
    busyCall: ['calls', 'busy'],
    cancelCall: ['calls', 'cancel'],
    endCall: ['calls', 'end'],
};

/** Not for backends: the file itself, and reports sent by participants' apps. */
const CLIENT_SIDE = ['getOpenApi', 'reportQuality'];

describe('OpenAPI coverage', () => {
    it('has a method for every backend operation', () => {
        const spec = parse(readFileSync(new URL('./fixtures/openapi.yaml', import.meta.url), 'utf8')) as { paths: Record<string, Record<string, { operationId?: string }>> };
        const operations = Object.values(spec.paths).flatMap((ops) => Object.values(ops).map((op) => op?.operationId).filter((id): id is string => typeof id === 'string'));

        expect(operations.filter((id) => !CLIENT_SIDE.includes(id)).sort()).toEqual(Object.keys(METHODS).sort());

        const live = new PiShiftLive({ apiKey: 'plk_test', fetch: async () => new Response() }) as unknown as Record<string, Record<string, unknown>>;
        for (const [operation, [resource, method]] of Object.entries(METHODS)) {
            const target = resource === null ? live : live[resource]!;
            expect(typeof target[method], `${operation}: missing ${resource ?? 'client'}.${method}()`).toBe('function');
        }
    });
});
