// -----------------------------------------------------------------------------
// Client of the FFF competitions API (the one behind fff.fr and epreuves.fff.fr).
//
// Public, read-only, no account: `https://api-dofa.fff.fr`, JSON-LD collections
// (`hydra:member`, paginated through `hydra:view` → `hydra:next`). Routes used:
//   - /api/clubs/{clubId}                     the club (name, logo)
//   - /api/clubs/{clubId}/calendrier          its upcoming matches, all teams
//   - /api/clubs/{clubId}/resultat            its played matches, all teams
//   - /api/compets/{cp}/phases/{ph}/poules/{gp}/classement_journees
//                                             the standings of one group
//
// This module only fetches and normalizes: no Gladys call, so it is tested with
// a stubbed `fetch` and recorded payloads, never the network.
// -----------------------------------------------------------------------------

import { dateFormatter } from './dateFormatter.js';

export const FFF_API_URL = 'https://api-dofa.fff.fr';

// Public page of a match on the FFF website, linked from the widget.
const MATCH_PAGE_URL = 'https://epreuves.fff.fr/competition/match';

// Every FFF date and kick-off time is French local time.
export const FFF_TIME_ZONE = 'Europe/Paris';

const REQUEST_TIMEOUT_MS = 15_000;
// A club calendar fits in one or two pages; the cap only bounds a broken
// `hydra:next` chain.
const MAX_PAGES = 10;

export class FffApiError extends Error {
  /**
   * @param {string} message English message (logged, shown in Gladys).
   * @param {{ status?: number, reason: 'not_found' | 'refused' | 'unavailable' | 'invalid' }} details
   */
  constructor(message, { status, reason }) {
    super(message);
    this.name = 'FffApiError';
    this.status = status;
    this.reason = reason;
  }
}

/**
 * Validate a club id typed by the user: the number in the club page URL on
 * fff.fr (`/competition/club/503959-u-s-hindisheim` → 503959).
 * @returns {string|null} the digits, or null when it is not a club number
 */
export function parseClubId(raw) {
  const text = String(raw ?? '').trim();
  // Also accept the whole URL or the "503959-u-s-hindisheim" slug.
  const match = text.match(/(?:club\/)?(\d{3,9})(?:-|$|\/)/);
  return match ? match[1] : null;
}

/**
 * GET one JSON document of the API.
 * @param {string} path absolute path (`/api/...`), query string included
 * @param {{ fetchImpl?: typeof fetch, baseUrl?: string }} [options]
 */
export async function fetchJson(
  path,
  { fetchImpl = globalThis.fetch, baseUrl = FFF_API_URL } = {},
) {
  let response;
  try {
    response = await fetchImpl(new URL(path, baseUrl), {
      headers: {
        Accept: 'application/ld+json, application/json;q=0.9',
        'Accept-Language': 'fr-FR,fr;q=0.9',
        'User-Agent': 'gladys-fff-mon-club-amateur (Gladys Assistant integration)',
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (err) {
    throw new FffApiError(`FFF API unreachable: ${err.message}`, { reason: 'unavailable' });
  }
  if (response.status === 404) {
    throw new FffApiError('Not found on the FFF API (check the club number)', {
      status: 404,
      reason: 'not_found',
    });
  }
  if (response.status === 401 || response.status === 403 || response.status === 429) {
    throw new FffApiError(`The FFF API refused the request (HTTP ${response.status})`, {
      status: response.status,
      reason: 'refused',
    });
  }
  if (!response.ok) {
    throw new FffApiError(`FFF API error (HTTP ${response.status})`, {
      status: response.status,
      reason: 'unavailable',
    });
  }
  // A bot-protection page comes back as HTML with a 200: never parse it.
  const contentType = response.headers?.get?.('content-type') ?? '';
  if (contentType.includes('text/html')) {
    throw new FffApiError('The FFF API answered with a web page instead of data', {
      status: response.status,
      reason: 'refused',
    });
  }
  try {
    return await response.json();
  } catch {
    throw new FffApiError('The FFF API answered with invalid JSON', {
      status: response.status,
      reason: 'invalid',
    });
  }
}

/**
 * GET every page of a JSON-LD collection.
 * @returns {Promise<object[]>} the concatenated `hydra:member` arrays
 */
export async function fetchCollection(path, options) {
  const members = [];
  let next = path;
  const seen = new Set();
  for (let page = 0; next && page < MAX_PAGES && !seen.has(next); page += 1) {
    seen.add(next);
    const body = await fetchJson(next, options);
    const items = Array.isArray(body) ? body : (body?.['hydra:member'] ?? []);
    members.push(...items);
    next = Array.isArray(body) ? null : (body?.['hydra:view']?.['hydra:next'] ?? null);
  }
  return members;
}

/** The club itself: `{ id, name, shortName, logo }`. */
export async function fetchClub(clubId, options) {
  const club = await fetchJson(`/api/clubs/${encodeURIComponent(clubId)}`, options);
  return {
    id: String(club?.cl_no ?? clubId),
    name: club?.name || club?.short_name || `Club ${clubId}`,
    shortName: club?.short_name || club?.name || `Club ${clubId}`,
    logo: typeof club?.logo === 'string' ? club.logo : null,
  };
}

/**
 * Every match of the club this season, upcoming and played, normalized and
 * sorted by kick-off. A match listed by both routes is kept once.
 */
export async function fetchClubMatches(clubId, options) {
  const id = encodeURIComponent(clubId);
  const [upcoming, played] = await Promise.all([
    fetchCollection(`/api/clubs/${id}/calendrier`, options),
    fetchCollection(`/api/clubs/${id}/resultat`, options),
  ]);
  const byId = new Map();
  for (const raw of [...upcoming, ...played]) {
    const match = normalizeMatch(raw, clubId);
    // The results route wins: it carries the score.
    if (match) byId.set(match.id, match);
  }
  return [...byId.values()].sort(compareMatches);
}

/**
 * Standings of one group: `[{ teamKey, clubId, rank, points, played }]`.
 * The API returns one line per team and per matchday: the latest one wins.
 */
export async function fetchStandings({ competitionId, phase, group }, options) {
  const path = `/api/compets/${competitionId}/phases/${phase}/poules/${group}/classement_journees`;
  const rows = await fetchCollection(path, options);
  const latest = new Map();
  for (const row of rows) {
    const teamKey = teamKeyOf(row?.equipe);
    const clubId = clubIdOf(row?.equipe);
    if (!teamKey || !clubId || !Number.isFinite(row?.rank)) continue;
    const key = `${clubId}/${teamKey}`;
    const previous = latest.get(key);
    if (!previous || String(row.date ?? '') >= String(previous.date ?? '')) {
      latest.set(key, row);
    }
  }
  return [...latest.values()].map((row) => ({
    teamKey: teamKeyOf(row.equipe),
    clubId: clubIdOf(row.equipe),
    rank: row.rank,
    points: Number.isFinite(row.point_count) ? row.point_count : null,
    played: Number.isFinite(row.total_games_count) ? row.total_games_count : null,
  }));
}

// --- Normalization -----------------------------------------------------------

/**
 * Stable key of a team inside its club: category + team number (`sem-1` for
 * the first senior team). It does not depend on the season, so a team keeps
 * its Gladys device from one season to the next.
 */
export function teamKeyOf(side) {
  if (!side || typeof side !== 'object') return null;
  if (side.category_code && Number.isFinite(Number(side.number))) {
    return `${String(side.category_code).trim()}-${Number(side.number)}`.toLowerCase();
  }
  if (side.code !== undefined && side.code !== null) return `code-${side.code}`;
  return null;
}

function clubIdOf(side) {
  const club = side?.club;
  if (club && typeof club === 'object' && club.cl_no !== undefined) return String(club.cl_no);
  // A JSON-LD reference such as "/api/clubs/503959".
  const ref = typeof club === 'string' ? club.match(/\/clubs\/(\d+)/) : null;
  return ref ? ref[1] : null;
}

/** Readable team label: "Seniors 1", "U13 2"... */
export function teamLabelOf(side) {
  const category = side?.category_label || side?.category_code || '';
  const number = Number(side?.number);
  const label = [category, Number.isFinite(number) && number > 0 ? number : '']
    .filter((part) => part !== '')
    .join(' ');
  return label || side?.short_name || 'Équipe';
}

function teamNameOf(side) {
  const name = side?.short_name || side?.short_name_federation || side?.club?.name || '?';
  const number = Number(side?.number);
  // "US Hindisheim 2": the FFF suffixes every team but the first.
  return Number.isFinite(number) && number > 1 ? `${name} ${number}` : name;
}

function scoreOf(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 ? number : null;
}

function slug(text) {
  return String(text)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * Offset of Paris time to UTC at a given instant, in minutes (+60 or +120).
 */
function parisOffsetMinutes(utcMs) {
  const parts = Object.fromEntries(
    dateFormatter('en-US', {
      timeZone: FFF_TIME_ZONE,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
      .formatToParts(new Date(utcMs))
      .map(({ type, value }) => [type, Number(value)]),
  );
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
  return Math.round((asUtc - Math.floor(utcMs / 60_000) * 60_000) / 60_000);
}

/**
 * Kick-off instant of a match, from the API `date` (the day) and `time`
 * ("15H00", French local time).
 * @returns {string|null} an ISO 8601 UTC instant
 */
export function parseKickoff(date, time) {
  const day = typeof date === 'string' ? date.match(/^(\d{4})-(\d{2})-(\d{2})/) : null;
  if (!day) return null;
  const clock = typeof time === 'string' ? time.match(/(\d{1,2})\s*[hH:]\s*(\d{2})?/) : null;
  const hour = clock ? Number(clock[1]) : 0;
  const minute = clock && clock[2] ? Number(clock[2]) : 0;
  const local = Date.UTC(Number(day[1]), Number(day[2]) - 1, Number(day[3]), hour, minute);
  // Two passes: the offset of the guess may differ around a DST change.
  let utc = local - parisOffsetMinutes(local) * 60_000;
  utc = local - parisOffsetMinutes(utc) * 60_000;
  return new Date(utc).toISOString();
}

function outcomeOf(goalsFor, goalsAgainst) {
  if (goalsFor === null || goalsAgainst === null) return null;
  if (goalsFor > goalsAgainst) return 'win';
  if (goalsFor < goalsAgainst) return 'loss';
  return 'draw';
}

/**
 * Normalize a raw API match, seen from the club's side.
 * @returns {object|null} null when the club does not play it
 */
export function normalizeMatch(raw, clubId) {
  if (!raw || typeof raw !== 'object' || raw.ma_no === undefined) return null;
  const club = String(clubId);
  const isHome = clubIdOf(raw.home) === club;
  const isAway = clubIdOf(raw.away) === club;
  if (!isHome && !isAway) return null;
  const ours = isHome ? raw.home : raw.away;
  const theirs = isHome ? raw.away : raw.home;
  const teamKey = teamKeyOf(ours);
  if (!teamKey) return null;

  const homeScore = scoreOf(raw.home_score);
  const awayScore = scoreOf(raw.away_score);
  const played = homeScore !== null && awayScore !== null;
  const goalsFor = played ? (isHome ? homeScore : awayScore) : null;
  const goalsAgainst = played ? (isHome ? awayScore : homeScore) : null;
  const postponed = !played && (!raw.date || /report/i.test(String(raw.status_label ?? '')));
  const homeName = teamNameOf(raw.home);
  const awayName = teamNameOf(raw.away);
  const terrain = raw.terrain && typeof raw.terrain === 'object' ? raw.terrain : {};

  return {
    id: String(raw.ma_no),
    kickoff: postponed ? null : parseKickoff(raw.date, raw.time),
    initialKickoff: raw.initial_date ? parseKickoff(raw.initial_date, raw.time) : null,
    postponed,
    played,
    team: { key: teamKey, label: teamLabelOf(ours) },
    side: isHome ? 'home' : 'away',
    opponent: teamNameOf(theirs),
    homeName,
    awayName,
    homeScore,
    awayScore,
    goalsFor,
    goalsAgainst,
    outcome: outcomeOf(goalsFor, goalsAgainst),
    forfeit: raw.home_is_forfeit === 'O' || raw.away_is_forfeit === 'O',
    competition: raw.competition?.name ?? '',
    matchday: raw.poule_journee?.name ?? '',
    group:
      raw.competition?.cp_no !== undefined &&
      raw.phase?.number !== undefined &&
      raw.poule?.stage_number !== undefined
        ? {
            competitionId: raw.competition.cp_no,
            phase: raw.phase.number,
            group: raw.poule.stage_number,
            championship: raw.competition.type === 'CH',
          }
        : null,
    venue: [terrain.name, terrain.city].filter(Boolean).join(', '),
    url: `${MATCH_PAGE_URL}/${raw.ma_no}-${slug(homeName)}-${slug(awayName)}/match`,
  };
}

/** Chronological order; postponed matches without a date go last. */
export function compareMatches(a, b) {
  const ka = a.kickoff ?? a.initialKickoff ?? '9999';
  const kb = b.kickoff ?? b.initialKickoff ?? '9999';
  return ka < kb ? -1 : ka > kb ? 1 : a.id.localeCompare(b.id);
}
