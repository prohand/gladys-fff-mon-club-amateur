// -----------------------------------------------------------------------------
// Test fixtures: FFF API payloads shaped like api-dofa.fff.fr answers
// (JSON-LD collections), and a `fetch` stub serving them. No network.
// -----------------------------------------------------------------------------

export const CLUB_ID = '503959';

export const CLUB = {
  '@id': `/api/clubs/${CLUB_ID}`,
  cl_no: 503959,
  name: 'UNION SPORTIVE HINDISHEIM',
  short_name: 'HINDISHEIM US',
  logo: 'https://example.invalid/logo.png',
};

export const SENIORS_1 = {
  short_name: 'HINDISHEIM US',
  category_code: 'SEM',
  category_label: 'Senior',
  number: 1,
  code: 1,
  club: { cl_no: 503959, logo: 'https://example.invalid/logo.png' },
};

export const U13_2 = {
  short_name: 'HINDISHEIM US',
  category_code: 'U13',
  category_label: 'U13',
  number: 2,
  code: 2,
  club: { cl_no: 503959 },
};

export const ERSTEIN = {
  short_name: 'ERSTEIN FC',
  category_code: 'SEM',
  category_label: 'Senior',
  number: 1,
  club: { cl_no: 500001 },
};

export const OBERNAI_2 = {
  short_name: 'OBERNAI FC',
  category_code: 'U13',
  category_label: 'U13',
  number: 2,
  club: { cl_no: 500002 },
};

const CHAMPIONSHIP = { cp_no: 412345, type: 'CH', name: 'D1 SENIORS' };

/** A raw API match. Scores null = not played yet. */
export function rawMatch({
  id,
  date,
  time = '15H00',
  home = SENIORS_1,
  away = ERSTEIN,
  homeScore = null,
  awayScore = null,
  statusLabel = '',
  competition = CHAMPIONSHIP,
}) {
  return {
    ma_no: id,
    competition,
    phase: { number: 1 },
    poule: { stage_number: 2, name: 'POULE B' },
    poule_journee: { number: 10, name: 'Journée 10' },
    home,
    away,
    terrain: { name: 'Stade Municipal', city: 'HINDISHEIM', zip_code: '67150' },
    date,
    time,
    status: homeScore === null ? 'A' : 'E',
    status_label: statusLabel,
    home_score: homeScore,
    away_score: awayScore,
    home_is_forfeit: 'N',
    away_is_forfeit: 'N',
  };
}

export const collection = (members, next = null) => ({
  '@context': '/api/contexts/MatchEntity',
  '@type': 'hydra:Collection',
  'hydra:member': members,
  'hydra:totalItems': members.length,
  ...(next ? { 'hydra:view': { 'hydra:next': next } } : {}),
});

/**
 * A `fetch` stub: `routes` maps a path (query string included) to a body, a
 * `{ status, body, contentType }` object, or a function returning either.
 * Unknown paths answer 404. `calls` records every requested path.
 */
export function stubFetch(routes) {
  const calls = [];
  const fetchImpl = async (url) => {
    const { pathname, search } = new URL(url);
    const path = `${pathname}${search}`;
    calls.push(path);
    let route = routes[path];
    if (typeof route === 'function') route = route();
    if (route === undefined) {
      return new Response('{}', { status: 404, headers: { 'content-type': 'application/json' } });
    }
    if (route instanceof Error) throw route;
    const {
      status = 200,
      body = route,
      contentType = 'application/ld+json',
    } = route && Object.hasOwn(route, 'status') ? route : { body: route };
    const payload = typeof body === 'string' ? body : JSON.stringify(body);
    return new Response(payload, { status, headers: { 'content-type': contentType } });
  };
  return { fetchImpl, calls };
}

// Saturday 12 December 2026, 10:00 Paris time.
export const NOW = Date.parse('2026-12-12T09:00:00Z');

/** Club routes for a season: one result, two upcoming matches. */
export function clubRoutes({ upcoming, played, standings } = {}) {
  return {
    [`/api/clubs/${CLUB_ID}`]: CLUB,
    [`/api/clubs/${CLUB_ID}/calendrier`]: collection(
      upcoming ?? [
        rawMatch({ id: 1001, date: '2026-12-13T00:00:00+00:00', time: '15H00' }),
        rawMatch({
          id: 2001,
          date: '2026-12-19T00:00:00+00:00',
          time: '10H30',
          home: OBERNAI_2,
          away: U13_2,
        }),
      ],
    ),
    [`/api/clubs/${CLUB_ID}/resultat`]: collection(
      played ?? [
        rawMatch({
          id: 999,
          date: '2026-12-06T00:00:00+00:00',
          home: ERSTEIN,
          away: SENIORS_1,
          homeScore: 1,
          awayScore: 3,
        }),
      ],
    ),
    '/api/compets/412345/phases/1/poules/2/classement_journees': collection(
      standings ?? [
        {
          equipe: SENIORS_1,
          rank: 3,
          point_count: 25,
          total_games_count: 9,
          date: '2026-11-29T00:00:00+00:00',
        },
        {
          equipe: SENIORS_1,
          rank: 2,
          point_count: 28,
          total_games_count: 10,
          date: '2026-12-06T00:00:00+00:00',
        },
        { equipe: ERSTEIN, rank: 5, point_count: 15, date: '2026-12-06T00:00:00+00:00' },
      ],
    ),
  };
}
