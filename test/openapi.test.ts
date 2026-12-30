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
    getStage: ['stage', 'get'],
    updateStage: ['stage', 'update'],
    lockSeat: ['stage', 'lockSeat'],
    unlockSeat: ['stage', 'unlockSeat'],
    inviteToStage: ['stage', 'invite'],
    bringOnStage: ['stage', 'bring'],
    sendBackToAudience: ['stage', 'sendBack'],
    lowerHandOf: ['stage', 'lowerHand'],
    listLives: ['lives', 'list'],
    startLive: ['lives', 'start'],
    getLive: ['lives', 'get'],
    joinLive: ['lives', 'join'],
    endLive: ['lives', 'end'],
    listAudioRooms: ['audioRooms', 'list'],
    openAudioRoom: ['audioRooms', 'open'],
    getAudioRoom: ['audioRooms', 'get'],
    joinAudioRoom: ['audioRooms', 'join'],
    muteAudioRoomSpeaker: ['audioRooms', 'muteSpeaker'],
    closeAudioRoom: ['audioRooms', 'close'],
    listMeetings: ['meetings', 'list'],
    scheduleMeeting: ['meetings', 'schedule'],
    getMeeting: ['meetings', 'get'],
    updateMeeting: ['meetings', 'update'],
    cancelMeeting: ['meetings', 'cancel'],
    joinMeeting: ['meetings', 'join'],
    endMeeting: ['meetings', 'end'],
    muteAllInMeeting: ['meetings', 'muteAll'],
    listMeetingParticipants: ['meetings', 'participants'],
    admitMeetingParticipant: ['meetings', 'admit'],
    denyMeetingParticipant: ['meetings', 'deny'],
    muteMeetingParticipant: ['meetings', 'mute'],
    removeMeetingParticipant: ['meetings', 'remove'],
    listRoomAgents: ['agents', 'list'],
    startAgent: ['agents', 'start'],
    stopAgent: ['agents', 'stop'],
};

/**
 * Not for backends: the file itself, and calls made by participants' apps with
 * their own participant token (quality reports, raising hands, answering stage
 * invitations, stepping down).
 */
const CLIENT_SIDE = ['getOpenApi', 'reportQuality', 'getMyStage', 'raiseMyHand', 'lowerMyHand', 'acceptStageInvitation', 'refuseStageInvitation', 'leaveStage'];

/** In the API but not in this version of the library yet. */
const NOT_YET = ['listRecordings', 'getRecording', 'listRoomRecordings', 'startRecording', 'stopRecording'];

describe('OpenAPI coverage', () => {
    it('has a method for every backend operation', () => {
        const spec = parse(readFileSync(new URL('./fixtures/openapi.yaml', import.meta.url), 'utf8')) as { paths: Record<string, Record<string, { operationId?: string }>> };
        const operations = Object.values(spec.paths).flatMap((ops) => Object.values(ops).map((op) => op?.operationId).filter((id): id is string => typeof id === 'string'));

        expect(operations.filter((id) => !CLIENT_SIDE.includes(id) && !NOT_YET.includes(id)).sort()).toEqual(Object.keys(METHODS).sort());

        const live = new PiShiftLive({ apiKey: 'plk_test', fetch: async () => new Response() }) as unknown as Record<string, Record<string, unknown>>;
        for (const [operation, [resource, method]] of Object.entries(METHODS)) {
            const target = resource === null ? live : live[resource]!;
            expect(typeof target[method], `${operation}: missing ${resource ?? 'client'}.${method}()`).toBe('function');
        }
    });

    it('participant-token operations are the ones the spec secures with a participant token', () => {
        const spec = parse(readFileSync(new URL('./fixtures/openapi.yaml', import.meta.url), 'utf8')) as {
            paths: Record<string, Record<string, { operationId?: string; security?: Record<string, unknown>[] }>>;
        };
        const participantOps = Object.values(spec.paths)
            .flatMap((ops) => Object.values(ops))
            .filter((op) => op?.security?.some((s) => 'participantToken' in s))
            .map((op) => op.operationId);

        expect(participantOps.sort()).toEqual(CLIENT_SIDE.filter((id) => id !== 'getOpenApi').sort());
    });
});
