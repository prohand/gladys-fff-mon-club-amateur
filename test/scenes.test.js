import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { SCENE_ACTIONS } from '../src/scenes.js';
import { createClubService } from '../src/service.js';
import { teamDeviceId } from '../src/devices/index.js';
import { normalizeConfig } from '../src/config.js';
import { CLUB_ID, NOW, clubRoutes, stubFetch } from './fixtures.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const config = normalizeConfig({ club_id: CLUB_ID });

function setup() {
  const gladys = createFakeGladys();
  const service = createClubService({
    gladys,
    fetchImpl: stubFetch(clubRoutes()).fetchImpl,
    now: () => NOW,
  });
  // Registered like index.js does, so the SDK runs them as Gladys would.
  for (const [key, handler] of Object.entries(SCENE_ACTIONS)) {
    gladys.onSceneAction(key, (fields) => handler(gladys, { fields, service, config }));
  }
  const team = (key) => teamDeviceId(gladys, CLUB_ID, { key });
  return { gladys, service, team };
}

function assertDeclaredOutputs(key, outputs) {
  const declared = manifest.scene_actions.find((a) => a.key === key).outputs.map((o) => o.key);
  for (const [name, value] of Object.entries(outputs)) {
    assert.ok(declared.includes(name), `${key}: output "${name}" is not declared`);
    assert.ok(value === null || typeof value !== 'object', `${key}: output "${name}" is a scalar`);
  }
}

test('refresh reads the club and counts teams and upcoming matches', async () => {
  const { gladys } = setup();
  const ack = await gladys.fake.sceneAction('refresh', {});
  assert.equal(ack.success, true);
  assert.deepEqual(ack.data.outputs, { teams: 2, upcoming_matches: 2 });
  assertDeclaredOutputs('refresh', ack.data.outputs);
});

test('get_next_match gives the next match of the chosen team, even before any refresh', async () => {
  const { gladys, team } = setup();
  const ack = await gladys.fake.sceneAction('get_next_match', { team: team('sem-1') });
  assert.equal(ack.success, true);
  assert.equal(ack.data.outputs.found, true);
  assert.equal(ack.data.outputs.opponent, 'ERSTEIN FC');
  assert.equal(ack.data.outputs.side, 'home');
  assert.equal(ack.data.outputs.kickoff, '2026-12-13T14:00:00.000Z');
  assert.match(ack.data.outputs.kickoff_text, /13\/12 15:00/);
  assert.equal(ack.data.outputs.venue, 'Stade Municipal, HINDISHEIM');
  assertDeclaredOutputs('get_next_match', ack.data.outputs);
});

test('get_last_result gives the score of the last match', async () => {
  const { gladys, team } = setup();
  const ack = await gladys.fake.sceneAction('get_last_result', { team: team('sem-1') });
  assert.deepEqual(
    { ...ack.data.outputs },
    {
      found: true,
      opponent: 'ERSTEIN FC',
      side: 'away',
      score: '3-1',
      goals_for: 3,
      goals_against: 1,
      outcome: 'win',
      competition: 'D1 SENIORS',
    },
  );
  assertDeclaredOutputs('get_last_result', ack.data.outputs);
});

test('a team without a played match answers found: false, not a failure', async () => {
  const { gladys, team } = setup();
  const ack = await gladys.fake.sceneAction('get_last_result', { team: team('u13-2') });
  assert.equal(ack.success, true);
  assert.deepEqual(ack.data.outputs, { found: false });
  const unknown = await gladys.fake.sceneAction('get_next_match', { team: 'ext:nope' });
  assert.deepEqual(unknown.data.outputs, { found: false });
});

test('a refused API fails the action, so the scene logs it', async () => {
  const gladys = createFakeGladys();
  const refused = { status: 403, body: '' };
  const routes = { ...clubRoutes(), [`/api/clubs/${CLUB_ID}/calendrier`]: refused };
  const service = createClubService({
    gladys,
    fetchImpl: stubFetch(routes).fetchImpl,
    now: () => NOW,
  });
  await assert.rejects(SCENE_ACTIONS.refresh(gladys, { fields: {}, service, config }), /refused/);
});
