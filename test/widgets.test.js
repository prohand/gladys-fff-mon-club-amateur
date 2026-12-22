import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { CLUB_MATCHES_WIDGET, WIDGETS, refreshWidgets } from '../src/widgets.js';
import { createClubService } from '../src/service.js';
import { teamDeviceId } from '../src/devices/index.js';
import { normalizeConfig } from '../src/config.js';
import { CLUB_ID, NOW, clubRoutes, stubFetch } from './fixtures.js';

const config = normalizeConfig({ club_id: CLUB_ID });
const widget = WIDGETS[CLUB_MATCHES_WIDGET];

async function setup({ refresh = true, routes = clubRoutes() } = {}) {
  const gladys = createFakeGladys();
  const service = createClubService({
    gladys,
    fetchImpl: stubFetch(routes).fetchImpl,
    now: () => NOW,
  });
  if (refresh) await service.refresh(config);
  const get = (settings = {}, language = 'fr') =>
    widget.get(gladys, { settings, language, units: 'metric', service, config });
  return { gladys, service, get, routes };
}

const ofType = (content, type) => content.components.filter((c) => c.type === type);

test('the club content is rendered exactly as sent', async () => {
  const { get } = await setup();
  for (const language of ['en', 'fr', 'de', 'es']) {
    assert.deepEqual(validateWidgetContent(await get({}, language)), []);
  }
});

test('the club content lists the next matches and the last results', async () => {
  const { get } = await setup();
  const content = await get();
  assert.equal(ofType(content, 'text')[0].text, 'HINDISHEIM US');
  const [cards] = ofType(content, 'card-list');
  assert.equal(cards.items.length, 2);
  assert.equal(cards.items[0].title, 'HINDISHEIM US – ERSTEIN FC');
  assert.match(cards.items[0].subtitle, /13\/12 15:00 · Senior 1/);
  assert.equal(cards.items[0].badge.text.fr, 'Domicile');
  assert.match(cards.items[0].links[0].url, /^https:\/\/epreuves\.fff\.fr\//);
  const [status] = ofType(content, 'status');
  assert.deepEqual(status.items[0], {
    label: 'Senior 1 @ ERSTEIN FC',
    value: '3-1',
    color: 'success',
  });
});

test('the team setting narrows the content to one team', async () => {
  const { gladys, get } = await setup();
  const content = await get({ team: teamDeviceId(gladys, CLUB_ID, { key: 'u13-2' }) });
  assert.deepEqual(validateWidgetContent(content), []);
  assert.equal(ofType(content, 'text')[0].text, 'HINDISHEIM US – U13 2');
  assert.equal(ofType(content, 'card-list')[0].items.length, 1);
  assert.equal(ofType(content, 'status').length, 0, 'no result yet');
});

test('before the first refresh, or without a club, the content explains it', async () => {
  const { get } = await setup({ refresh: false });
  const content = await get();
  assert.deepEqual(validateWidgetContent(content), []);
  assert.equal(content.components.length, 1);

  const gladys = createFakeGladys();
  const service = createClubService({ gladys, fetchImpl: stubFetch({}).fetchImpl });
  await service.refresh(normalizeConfig());
  const empty = await widget.get(gladys, { settings: {}, language: 'en', service, config });
  assert.match(empty.components[0].text.en, /club number/);
});

test('a failed refresh keeps the last data and says so', async () => {
  const { service, get, routes } = await setup();
  routes[`/api/clubs/${CLUB_ID}/resultat`] = { status: 503, body: '' };
  await assert.rejects(service.refresh(config));
  const content = await get();
  assert.deepEqual(validateWidgetContent(content), []);
  assert.ok(ofType(content, 'card-list').length === 1, 'the matches are still shown');
  assert.ok(ofType(content, 'text').some((c) => c.variant === 'caption'));
});

test('the refresh button refreshes and answers a short toast', async () => {
  const { gladys, service, get } = await setup({ refresh: false });
  const content = await get();
  assert.equal(ofType(content, 'button').length, 0, 'no button before any data');
  await service.refresh(config);
  const [button] = ofType(await get(), 'button');
  const toast = await widget.action(gladys, {
    actionKey: button.action.key,
    params: {},
    settings: {},
    service,
    config,
  });
  assert.match(toast.en, /2 upcoming/);
  for (const lang of ['en', 'fr', 'de', 'es']) assert.ok(toast[lang].length <= 200);
});

test('an unknown widget action fails, so the user sees the error', async () => {
  const { gladys, service } = await setup();
  await assert.rejects(
    widget.action(gladys, { actionKey: 'nope', params: {}, settings: {}, service, config }),
    /Unknown widget action/,
  );
});

test('refreshWidgets nudges every widget', () => {
  const gladys = createFakeGladys();
  refreshWidgets(gladys);
  assert.deepEqual(gladys.fake.widgetRefreshes, Object.keys(WIDGETS));
});
