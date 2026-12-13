// End-to-end check against a running PiShift Live (build first):
//   PISHIFT_LIVE_URL=… PISHIFT_LIVE_KEY=plk_… [PISHIFT_LIVE_OTHER_KEY=plk_…] node examples/smoke.mjs
import { randomBytes } from 'node:crypto';
import { AuthenticationError, NotFoundError, PiShiftLive, ValidationError } from '../dist/esm/index.js';

const baseUrl = process.env.PISHIFT_LIVE_URL;
const live = new PiShiftLive({ apiKey: process.env.PISHIFT_LIVE_KEY, baseUrl });
const room = `smoke-${randomBytes(3).toString('hex')}`;
const ok = (what) => console.log(`ok  ${what}`);
const assert = (cond, what) => { if (!cond) throw new Error(`FAILED ${what}`); };

const project = await live.project();
ok(`project ${project.slug}: services ${project.services.map((s) => s.name)}, roles ${project.roles.map((r) => r.name)}`);

const token = await live.tokens.create({ room, identity: 'smoke-host', role: 'host', ttl: 600 });
ok(`token for ${token.room} (${token.service}), expires ${token.expires_at}`);

assert((await live.rooms.list()).some((r) => r.name === room), 'room listed');
ok('room listed');

assert((await live.rooms.updateMetadata(room, '{"topic":"smoke"}')).metadata === '{"topic":"smoke"}', 'metadata');
ok('metadata set');

await live.tokens.create({ room, identity: 'x', role: 'no-such-role' }).catch((e) => {
    assert(e instanceof ValidationError, 'unknown role is a ValidationError');
    ok(`unknown role refused (${e.code})`);
});

if (process.env.PISHIFT_LIVE_OTHER_KEY) {
    const other = new PiShiftLive({ apiKey: process.env.PISHIFT_LIVE_OTHER_KEY, baseUrl });
    assert(!(await other.rooms.list()).some((r) => r.name === room), 'other project sees no acme room');
    const err = await other.rooms.delete(room).catch((e) => e);
    assert(err instanceof NotFoundError, 'other project cannot close acme room');
    assert((await live.rooms.list()).some((r) => r.name === room), 'acme room survives');
    ok('other project cannot see or close the room');
}

const bad = await new PiShiftLive({ apiKey: 'plk_bad.key', baseUrl }).project().catch((e) => e);
assert(bad instanceof AuthenticationError && bad.status === 401, 'bad key 401');
ok('bad key refused (401)');

await live.rooms.delete(room);
ok('room closed');

ok(`usage ${(await live.usage.get()).totals.participant_minutes} min`);
ok(`sessions ${(await live.sessions.list({ per_page: 5 })).meta.total}`);
const sub = await live.subscription();
ok(`subscription ${sub ? `${sub.plan.name} (${sub.status})` : 'none'}`);
console.log('all good');
