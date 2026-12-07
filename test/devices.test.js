import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import {
  buildDiscoveredDevices,
  buildStates,
  findTeamByDevice,
  teamDeviceId,
} from '../src/devices/index.js';
import { buildTeamDevice, teamStates } from '../src/devices/team.js';

const gladys = createFakeGladys();
const club = { id: '503959', name: 'UNION SPORTIVE HINDISHEIM', shortName: 'HINDISHEIM US' };
const team = (key, label, extra = {}) => ({
  key,
  label,
  upcoming: [],
  results: [],
  next: null,
  last: null,
  standing: null,
  ...extra,
});
const snapshot = { club, teams: [team('sem-1', 'Senior 1'), team('u13-2', 'U13 2')], matches: [] };

test('Gladys accepts the discovery payload', async () => {
  const fresh = createFakeGladys();
  await fresh.publishDiscoveredDevices(buildDiscoveredDevices(fresh, snapshot));
  assert.equal(fresh.fake.discoveredDevices.length, 2);
});

test('nothing is discovered before the first refresh', () => {
  assert.deepEqual(buildDiscoveredDevices(gladys, null), []);
});

test('every feature carries the columns Gladys needs to create it', () => {
  for (const device of buildDiscoveredDevices(gladys, snapshot)) {
    for (const feature of device.features) {
      const where = `${device.name} / ${feature.name}`;
      assert.ok(typeof feature.name === 'string' && feature.name.length > 0, `${where}: name`);
      assert.ok(Number.isFinite(feature.min), `${where}: min`);
      assert.ok(Number.isFinite(feature.max), `${where}: max`);
      assert.ok(feature.min <= feature.max, `${where}: min <= max`);
      assert.equal(typeof feature.read_only, 'boolean', `${where}: read_only`);
      assert.equal(typeof feature.has_feedback, 'boolean', `${where}: has_feedback`);
      assert.equal(feature.read_only, true, `${where}: a team is read-only`);
    }
  }
});

test('Gladys never polls a team: the service refreshes them all at once', () => {
  for (const device of buildDiscoveredDevices(gladys, snapshot)) {
    assert.equal(device.should_poll, false);
    assert.equal(device.poll_frequency, undefined);
  }
});

test('the external ids are built from the club number and the team, never the name', () => {
  const renamed = { ...club, shortName: 'U.S. HINDISHEIM' };
  const a = buildTeamDevice(gladys, club, team('sem-1', 'Senior 1'));
  const b = buildTeamDevice(gladys, renamed, team('sem-1', 'Seniors'));
  assert.equal(a.external_id, b.external_id);
  assert.equal(a.external_id, 'ext:test-integration:team:503959-sem-1');
  const ids = buildDiscoveredDevices(gladys, snapshot).map((d) => d.external_id);
  assert.equal(new Set(ids).size, ids.length);
});

test('findTeamByDevice routes a device back to its team', () => {
  const id = teamDeviceId(gladys, club.id, { key: 'u13-2' });
  assert.equal(findTeamByDevice(gladys, snapshot, id).label, 'U13 2');
  assert.equal(findTeamByDevice(gladys, snapshot, 'ext:other'), undefined);
  assert.equal(findTeamByDevice(gladys, null, id), undefined);
});

test('teamStates publishes texts as text and numbers as state', () => {
  const next = {
    kickoff: '2026-12-13T14:00:00.000Z',
    side: 'away',
    opponent: 'ERSTEIN FC',
  };
  const last = { goalsFor: 2, goalsAgainst: 2, side: 'home', opponent: 'OBERNAI FC' };
  const states = teamStates(
    gladys,
    club.id,
    team('sem-1', 'Senior 1', { next, last, standing: { rank: 1, points: 30 } }),
    Date.parse('2026-12-13T06:00:00Z'),
  );
  const byFeature = Object.fromEntries(
    states.map((s) => [s.device_feature_external_id.split(':').at(-1), s.text ?? s.state]),
  );
  assert.deepEqual(byFeature, {
    'next-match': 'dim. 13/12 15:00 · @ ERSTEIN FC',
    'days-to-next-match': 0,
    'last-result': '2-2 vs OBERNAI FC',
    'last-goals-for': 2,
    'last-goals-against': 2,
    rank: 1,
    points: 30,
  });
});

test('buildStates only covers the teams the user created', () => {
  const fresh = createFakeGladys();
  assert.deepEqual(buildStates(fresh, snapshot), []);
  fresh.devices.push({ external_id: teamDeviceId(fresh, club.id, { key: 'sem-1' }) });
  const states = buildStates(fresh, snapshot);
  assert.ok(states.length > 0);
  assert.ok(states.every((s) => s.device_feature_external_id.includes('503959-sem-1')));
});
