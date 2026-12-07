import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FffApiError,
  fetchClub,
  fetchClubMatches,
  fetchCollection,
  fetchJson,
  fetchStandings,
  normalizeMatch,
  parseClubId,
  parseKickoff,
  teamKeyOf,
} from '../src/fff.js';
import {
  CLUB_ID,
  ERSTEIN,
  SENIORS_1,
  U13_2,
  clubRoutes,
  collection,
  rawMatch,
  stubFetch,
} from './fixtures.js';

test('parseClubId accepts the number, the slug or the club page address', () => {
  assert.equal(parseClubId('503959'), '503959');
  assert.equal(parseClubId(' 503959 '), '503959');
  assert.equal(parseClubId(503959), '503959');
  assert.equal(parseClubId('503959-u-s-hindisheim'), '503959');
  assert.equal(
    parseClubId(
      'https://www.fff.fr/competition/club/503959-u-s-hindisheim/equipe/2026_503959_SEM_1/resultats-et-calendrier.html',
    ),
    '503959',
  );
  assert.equal(parseClubId(''), null);
  assert.equal(parseClubId(undefined), null);
  assert.equal(parseClubId('hindisheim'), null);
});

test('parseKickoff reads French local time, winter and summer', () => {
  assert.equal(parseKickoff('2026-12-13T00:00:00+00:00', '15H00'), '2026-12-13T14:00:00.000Z');
  assert.equal(parseKickoff('2026-06-13T00:00:00+00:00', '15H00'), '2026-06-13T13:00:00.000Z');
  assert.equal(parseKickoff('2026-12-13', '10h30'), '2026-12-13T09:30:00.000Z');
  assert.equal(parseKickoff('2026-12-13', '20:45'), '2026-12-13T19:45:00.000Z');
  assert.equal(parseKickoff('2026-12-13', null), '2026-12-12T23:00:00.000Z', 'midnight by default');
  assert.equal(parseKickoff(null, '15H00'), null);
});

test('teamKeyOf is category + team number, whatever the season', () => {
  assert.equal(teamKeyOf(SENIORS_1), 'sem-1');
  assert.equal(teamKeyOf(U13_2), 'u13-2');
  assert.equal(teamKeyOf({ code: 42 }), 'code-42');
  assert.equal(teamKeyOf(null), null);
});

test('normalizeMatch reads an away win from the club side', () => {
  const match = normalizeMatch(
    rawMatch({
      id: 999,
      date: '2026-12-06T00:00:00+00:00',
      home: ERSTEIN,
      away: SENIORS_1,
      homeScore: 1,
      awayScore: 3,
    }),
    CLUB_ID,
  );
  assert.equal(match.id, '999');
  assert.equal(match.side, 'away');
  assert.equal(match.opponent, 'ERSTEIN FC');
  assert.equal(match.team.key, 'sem-1');
  assert.equal(match.team.label, 'Senior 1');
  assert.equal(match.played, true);
  assert.equal(match.goalsFor, 3);
  assert.equal(match.goalsAgainst, 1);
  assert.equal(match.outcome, 'win');
  assert.equal(match.venue, 'Stade Municipal, HINDISHEIM');
  assert.deepEqual(match.group, {
    competitionId: 412345,
    phase: 1,
    group: 2,
    championship: true,
  });
  assert.match(match.url, /^https:\/\/epreuves\.fff\.fr\/competition\/match\/999-erstein-fc-/);
});

test('normalizeMatch flags a postponed match and names the second teams', () => {
  const match = normalizeMatch(
    rawMatch({ id: 5, date: null, home: U13_2, statusLabel: 'Reporté' }),
    CLUB_ID,
  );
  assert.equal(match.postponed, true);
  assert.equal(match.kickoff, null);
  assert.equal(match.played, false);
  assert.equal(match.outcome, null);
  assert.equal(match.homeName, 'HINDISHEIM US 2');
});

test('normalizeMatch ignores a match the club does not play', () => {
  assert.equal(
    normalizeMatch(rawMatch({ id: 6, date: '2026-12-13', home: ERSTEIN, away: ERSTEIN }), CLUB_ID),
    null,
  );
  assert.equal(normalizeMatch({}, CLUB_ID), null);
});

test('fetchCollection follows hydra:next', async () => {
  const { fetchImpl, calls } = stubFetch({
    '/api/x': collection([{ a: 1 }], '/api/x?page=2'),
    '/api/x?page=2': collection([{ a: 2 }]),
  });
  assert.deepEqual(await fetchCollection('/api/x', { fetchImpl }), [{ a: 1 }, { a: 2 }]);
  assert.deepEqual(calls, ['/api/x', '/api/x?page=2']);
});

test('fetchJson turns the API failures into typed errors', async () => {
  const { fetchImpl } = stubFetch({
    '/refused': { status: 403, body: '<html></html>', contentType: 'text/html' },
    '/html': { status: 200, body: '<!doctype html><title>FFF</title>', contentType: 'text/html' },
    '/down': { status: 503, body: '' },
    '/broken': { status: 200, body: 'not json' },
    '/offline': new Error('ECONNREFUSED'),
  });
  const reasonOf = async (path) => {
    try {
      await fetchJson(path, { fetchImpl });
    } catch (err) {
      assert.ok(err instanceof FffApiError);
      return err.reason;
    }
    return 'resolved';
  };
  assert.equal(await reasonOf('/missing'), 'not_found');
  assert.equal(await reasonOf('/refused'), 'refused');
  assert.equal(await reasonOf('/html'), 'refused');
  assert.equal(await reasonOf('/down'), 'unavailable');
  assert.equal(await reasonOf('/broken'), 'invalid');
  assert.equal(await reasonOf('/offline'), 'unavailable');
});

test('fetchClub returns the club name', async () => {
  const { fetchImpl } = stubFetch(clubRoutes());
  const club = await fetchClub(CLUB_ID, { fetchImpl });
  assert.equal(club.name, 'UNION SPORTIVE HINDISHEIM');
  assert.equal(club.shortName, 'HINDISHEIM US');
});

test('fetchClubMatches merges the calendar and the results, in kick-off order', async () => {
  const duplicate = rawMatch({
    id: 1001,
    date: '2026-12-13T00:00:00+00:00',
    homeScore: 2,
    awayScore: 2,
  });
  const routes = clubRoutes();
  routes[`/api/clubs/${CLUB_ID}/resultat`]['hydra:member'].push(duplicate);
  const { fetchImpl } = stubFetch(routes);
  const matches = await fetchClubMatches(CLUB_ID, { fetchImpl });
  assert.deepEqual(
    matches.map((m) => m.id),
    ['999', '1001', '2001'],
  );
  assert.equal(matches[1].played, true, 'the results route wins');
});

test('fetchStandings keeps the latest line of each team', async () => {
  const { fetchImpl } = stubFetch(clubRoutes());
  const standings = await fetchStandings(
    { competitionId: 412345, phase: 1, group: 2 },
    { fetchImpl },
  );
  const ours = standings.find((row) => row.clubId === CLUB_ID && row.teamKey === 'sem-1');
  assert.deepEqual(ours, { teamKey: 'sem-1', clubId: CLUB_ID, rank: 2, points: 28, played: 10 });
  assert.equal(standings.length, 2);
});
