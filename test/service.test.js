import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { createClubService, summarizeTeams } from '../src/service.js';
import { buildDiscoveredDevices, teamDeviceId } from '../src/devices/index.js';
import { FEATURE, NO_VALUE, teamIds } from '../src/devices/team.js';
import { SCENE_TRIGGERS } from '../src/events.js';
import { createMemoryStore } from '../src/store.js';
import { normalizeConfig } from '../src/config.js';
import { ACTIONS } from '../src/actions.js';
import { CLUB_ID, NOW, clubRoutes, rawMatch, stubFetch } from './fixtures.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const config = normalizeConfig({ club_id: CLUB_ID });

/** A fake Gladys, a service on stubbed routes, and a controllable clock. */
async function setup({ routes = clubRoutes(), create = true, store = createMemoryStore() } = {}) {
  const gladys = createFakeGladys();
  const stub = stubFetch(routes);
  const clock = { now: NOW };
  let updates = 0;
  const service = createClubService({
    gladys,
    store,
    fetchImpl: stub.fetchImpl,
    now: () => clock.now,
    onUpdate: () => {
      updates += 1;
    },
  });
  await service.refresh(config);
  if (create) {
    // The user adds every team from the Discovery screen.
    await gladys.publishDiscoveredDevices(buildDiscoveredDevices(gladys, service.snapshot()));
    for (const device of gladys.fake.discoveredDevices) {
      await gladys.fake.deviceCreated(device);
    }
    await service.refresh(config);
  }
  return { gladys, service, stub, clock, routes, updates: () => updates };
}

const featureOf = (gladys, key, feature) => teamIds(gladys, CLUB_ID, key).feature(feature);

test('summarizeTeams groups the matches by team', async () => {
  const { service } = await setup({ create: false });
  const teams = service.snapshot().teams;
  assert.deepEqual(
    teams.map((t) => t.key),
    ['sem-1', 'u13-2'],
  );
  const seniors = teams[0];
  assert.equal(seniors.next.id, '1001');
  assert.equal(seniors.last.id, '999');
  assert.equal(teams[1].last, null);
  assert.deepEqual(summarizeTeams([]), []);
});

test('a match being played stays "next" until its score is in', async () => {
  const { service } = await setup({ create: false });
  const kickoff = Date.parse(service.snapshot().teams[0].next.kickoff);
  const during = summarizeTeams(service.snapshot().matches, kickoff + 60 * 60_000);
  assert.equal(during[0].next.id, '1001');
  const later = summarizeTeams(service.snapshot().matches, kickoff + 3 * 3_600_000);
  assert.equal(later[0].next, null);
});

test('the discovery offers one device per team, accepted by Gladys', async () => {
  const { gladys } = await setup();
  const names = gladys.fake.discoveredDevices.map((d) => d.name);
  assert.deepEqual(names, ['HINDISHEIM US – Senior 1', 'HINDISHEIM US – U13 2']);
});

test('the created teams get their next match, last result and standing', async () => {
  const { gladys } = await setup();
  assert.equal(
    gladys.fake.lastState(featureOf(gladys, 'sem-1', FEATURE.NEXT_MATCH)),
    'dim. 13/12 15:00 · vs ERSTEIN FC',
  );
  assert.equal(gladys.fake.lastState(featureOf(gladys, 'sem-1', FEATURE.DAYS_TO_NEXT_MATCH)), 1);
  assert.equal(
    gladys.fake.lastState(featureOf(gladys, 'sem-1', FEATURE.LAST_RESULT)),
    '3-1 @ ERSTEIN FC',
  );
  assert.equal(gladys.fake.lastState(featureOf(gladys, 'sem-1', FEATURE.LAST_GOALS_FOR)), 3);
  assert.equal(gladys.fake.lastState(featureOf(gladys, 'sem-1', FEATURE.LAST_GOALS_AGAINST)), 1);
  assert.equal(gladys.fake.lastState(featureOf(gladys, 'sem-1', FEATURE.RANK)), 2);
  assert.equal(gladys.fake.lastState(featureOf(gladys, 'sem-1', FEATURE.POINTS)), 28);
  // No result yet, no standing: a placeholder text, no made-up number.
  assert.equal(gladys.fake.lastState(featureOf(gladys, 'u13-2', FEATURE.LAST_RESULT)), NO_VALUE);
  assert.equal(gladys.fake.lastState(featureOf(gladys, 'u13-2', FEATURE.RANK)), undefined);
});

test('nothing is published for a team the user did not add', async () => {
  const { gladys } = await setup({ create: false });
  assert.equal(gladys.fake.states.length, 0);
});

test('an unchanged refresh publishes nothing again', async () => {
  const { gladys, service } = await setup();
  const before = gladys.fake.states.length;
  await service.refresh(config);
  assert.equal(gladys.fake.states.length, before);
});

test('the first refresh takes a baseline: no scene event for the past season', async () => {
  const { gladys } = await setup();
  assert.equal(gladys.fake.sceneEvents.length, 0);
});

test('a new result fires match_result with the declared data', async () => {
  const { gladys, service, routes } = await setup();
  routes[`/api/clubs/${CLUB_ID}/resultat`]['hydra:member'].push(
    rawMatch({ id: 1001, date: '2026-12-13T00:00:00+00:00', homeScore: 0, awayScore: 2 }),
  );
  await service.refresh(config);
  const [event] = gladys.fake.sceneEvents.filter((e) => e.key === SCENE_TRIGGERS.MATCH_RESULT);
  assert.ok(event, 'match_result fired');
  assert.equal(event.data.team, teamDeviceId(gladys, CLUB_ID, { key: 'sem-1' }));
  assert.equal(event.data.outcome, 'loss');
  assert.equal(event.data.score, '0-2');
  assert.equal(event.data.side, 'home');
  assert.equal(
    gladys.fake.lastState(featureOf(gladys, 'sem-1', FEATURE.LAST_RESULT)),
    '0-2 vs ERSTEIN FC',
  );
  await service.refresh(config);
  assert.equal(
    gladys.fake.sceneEvents.filter((e) => e.key === SCENE_TRIGGERS.MATCH_RESULT).length,
    1,
    'once per match',
  );
});

test('match_upcoming fires once, reminder_hours before kick-off', async () => {
  const { gladys, service, clock } = await setup();
  // Saturday 10:00, kick-off Sunday 15:00: 29 hours, outside the 24 h window.
  assert.equal(gladys.fake.sceneEvents.length, 0);
  clock.now = Date.parse('2026-12-12T15:00:00Z');
  await service.refresh(config);
  const upcoming = gladys.fake.sceneEvents.filter((e) => e.key === SCENE_TRIGGERS.MATCH_UPCOMING);
  assert.equal(upcoming.length, 1);
  assert.equal(upcoming[0].data.opponent, 'ERSTEIN FC');
  assert.equal(upcoming[0].data.kickoff, '2026-12-13T14:00:00.000Z');
  assert.equal(upcoming[0].data.hours_left, 23);
  await service.refresh(config);
  assert.equal(
    gladys.fake.sceneEvents.filter((e) => e.key === SCENE_TRIGGERS.MATCH_UPCOMING).length,
    1,
  );
});

test('a moved or postponed match fires match_rescheduled', async () => {
  const { gladys, service, routes } = await setup();
  const calendar = routes[`/api/clubs/${CLUB_ID}/calendrier`]['hydra:member'];
  calendar[0] = rawMatch({ id: 1001, date: '2026-12-13T00:00:00+00:00', time: '14H30' });
  await service.refresh(config);
  calendar[0] = rawMatch({ id: 1001, date: null, statusLabel: 'Reporté' });
  await service.refresh(config);
  const events = gladys.fake.sceneEvents.filter((e) => e.key === SCENE_TRIGGERS.MATCH_RESCHEDULED);
  assert.equal(events.length, 2);
  assert.equal(events[0].data.change, 'moved');
  assert.equal(events[0].data.previous_kickoff, '2026-12-13T14:00:00.000Z');
  assert.equal(events[0].data.new_kickoff, '2026-12-13T13:30:00.000Z');
  assert.equal(events[1].data.change, 'postponed');
  assert.equal(events[1].data.new_kickoff, '');
});

test('every scene event only carries keys its trigger declares', async () => {
  const { gladys, service, routes, clock } = await setup();
  routes[`/api/clubs/${CLUB_ID}/resultat`]['hydra:member'].push(
    rawMatch({ id: 1001, date: '2026-12-13T00:00:00+00:00', homeScore: 1, awayScore: 1 }),
  );
  const calendar = routes[`/api/clubs/${CLUB_ID}/calendrier`]['hydra:member'];
  calendar[1] = { ...calendar[1], time: '11H00' };
  clock.now = Date.parse('2026-12-18T12:00:00Z');
  await service.refresh(config);
  const keys = new Set(gladys.fake.sceneEvents.map((e) => e.key));
  assert.equal(keys.size, 3, 'the three triggers fired');
  for (const { key, data } of gladys.fake.sceneEvents) {
    const trigger = manifest.scene_triggers.find((t) => t.key === key);
    const declared = [...trigger.fields, ...trigger.variables].map((f) => f.key);
    for (const [name, value] of Object.entries(data)) {
      assert.ok(declared.includes(name), `${key}: data.${name} is not declared`);
      assert.ok(value === null || typeof value !== 'object', `${key}: data.${name} is flat`);
    }
    for (const field of trigger.fields.filter((f) => f.options)) {
      assert.ok(
        field.options.some((option) => option.value === data[field.key]),
        `${key}: data.${field.key} must be one of the filter options`,
      );
    }
  }
});

test('the trigger memory survives a restart: nothing fires twice', async () => {
  const store = createMemoryStore();
  const first = await setup({ store });
  first.routes[`/api/clubs/${CLUB_ID}/resultat`]['hydra:member'].push(
    rawMatch({ id: 1001, date: '2026-12-13T00:00:00+00:00', homeScore: 4, awayScore: 0 }),
  );
  await first.service.refresh(config);
  assert.equal(first.gladys.fake.sceneEvents.length, 1);

  // Restart: new service, same store, same data.
  const second = await setup({ store, routes: first.routes });
  assert.equal(second.gladys.fake.sceneEvents.length, 0);
});

test('a refused API sets the connection status and is retried after 5 minutes', async () => {
  const routes = clubRoutes();
  const { gladys, service, clock } = await setup({ routes, create: false });
  assert.equal(gladys.fake.connectionStatus.connected, true);
  routes[`/api/clubs/${CLUB_ID}/calendrier`] = { status: 403, body: '' };
  clock.now += 31 * 60_000;
  assert.equal(service.isDue(config), true);
  await assert.rejects(service.refresh(config), /refused/);
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.equal(service.lastError(), 'refused');
  assert.ok(service.snapshot(), 'the last good data is kept');
  clock.now += 2 * 60_000;
  assert.equal(service.isDue(config), false);
  clock.now += 3 * 60_000;
  assert.equal(service.isDue(config), true);
});

test('the refresh follows the poll_frequency of the config', async () => {
  const { service, clock, updates } = await setup({ create: false });
  assert.equal(updates(), 1, 'the widget is nudged after a refresh');
  assert.equal(service.isDue(config), false);
  clock.now += 29 * 60_000;
  assert.equal(service.isDue(config), false);
  clock.now += 60_000;
  assert.equal(service.isDue(config), true);
  assert.equal(service.isDue(normalizeConfig({ club_id: CLUB_ID, poll_frequency: 3600 })), false);
});

test('concurrent refreshes share one request', async () => {
  const { service, stub } = await setup({ create: false });
  const before = stub.calls.length;
  await Promise.all([service.refresh(config), service.refresh(config)]);
  assert.equal(stub.calls.length - before, 2, 'calendar + results, once (club cached)');
});

test('without a club number, nothing is fetched and the status says why', async () => {
  const gladys = createFakeGladys();
  const stub = stubFetch({});
  const service = createClubService({ gladys, fetchImpl: stub.fetchImpl });
  assert.deepEqual(await service.refresh(normalizeConfig()), { configured: false });
  assert.equal(stub.calls.length, 0);
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.ok(gladys.fake.connectionStatus.message.fr);
});

test('the test_connection action names the club and counts its teams', async () => {
  const { gladys, service } = await setup({ create: false });
  const message = await ACTIONS.test_connection(gladys, { fields: {}, service, config });
  assert.match(message.en, /UNION SPORTIVE HINDISHEIM: 2 teams, 2 upcoming/);
  for (const lang of ['fr', 'de', 'es']) assert.ok(message[lang], `${lang} message`);
});

test('the test_connection action explains an unknown club', async () => {
  const gladys = createFakeGladys();
  const service = createClubService({ gladys, fetchImpl: stubFetch({}).fetchImpl });
  const message = await ACTIONS.test_connection(gladys, { fields: {}, service, config });
  assert.match(message.en, /not found/);
});
