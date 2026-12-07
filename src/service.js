// -----------------------------------------------------------------------------
// The club service: one refresh reads the club matches once for every team,
// then feeds every Gladys surface from that snapshot:
//   - the states of the created team devices (publishChangedStates);
//   - the scene triggers (src/events.js), with a memory persisted in /data;
//   - the dashboard widget and the scene actions (read the snapshot);
//   - the connection status of the Configuration screen.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { FffApiError, fetchClub, fetchClubMatches, fetchStandings } from './fff.js';
import { buildStates, createdTeams, teamDeviceId } from './devices/index.js';
import { detectEvents, eventData } from './events.js';
import { createMemoryStore } from './store.js';
import { text } from './format.js';

const logger = createLogger({ name: 'club' });

// A match without a score stays "next" this long after kick-off: it is being
// played, the result is not in yet.
const IN_PROGRESS_MS = 2 * 3_600_000;
// Re-send unchanged states this often, so they stay recently dated in Gladys.
const STATE_HEARTBEAT_MS = 6 * 3_600_000;
// Gladys ticks drift: a refresh due within the next half-minute runs now.
const DUE_TOLERANCE_MS = 30_000;
// After a failure, retry sooner than the normal interval, but never hammer.
const RETRY_DELAY_MS = 5 * 60_000;

const ERROR_MESSAGES = {
  no_club: text(
    'Enter the FFF number of your club in the configuration.',
    'Saisissez le numéro FFF de votre club dans la configuration.',
    'Geben Sie die FFF-Nummer Ihres Vereins in der Konfiguration ein.',
    'Introduzca el número FFF de su club en la configuración.',
  ),
  not_found: text(
    'Club not found on the FFF website: check its number.',
    'Club introuvable sur le site de la FFF : vérifiez son numéro.',
    'Verein auf der FFF-Website nicht gefunden: Nummer prüfen.',
    'Club no encontrado en la web de la FFF: compruebe su número.',
  ),
  refused: text(
    'The FFF website refused the request, new attempt at the next refresh.',
    'Le site de la FFF a refusé la requête, nouvel essai au prochain rafraîchissement.',
    'Die FFF-Website hat die Anfrage abgelehnt, neuer Versuch bei der nächsten Aktualisierung.',
    'La web de la FFF rechazó la solicitud, nuevo intento en la próxima actualización.',
  ),
  unavailable: text(
    'The FFF website is unreachable, new attempt at the next refresh.',
    'Le site de la FFF est injoignable, nouvel essai au prochain rafraîchissement.',
    'Die FFF-Website ist nicht erreichbar, neuer Versuch bei der nächsten Aktualisierung.',
    'La web de la FFF no responde, nuevo intento en la próxima actualización.',
  ),
};

/** Localized message of a refresh failure. */
export function errorMessage(reason) {
  return ERROR_MESSAGES[reason] ?? ERROR_MESSAGES.unavailable;
}

/**
 * Group the club matches by team: next match, last result, upcoming list.
 * @returns {object[]} teams sorted by key (category, then team number)
 */
export function summarizeTeams(matches, now = Date.now()) {
  const teams = new Map();
  for (const match of matches) {
    if (!teams.has(match.team.key)) {
      teams.set(match.team.key, {
        key: match.team.key,
        label: match.team.label,
        upcoming: [],
        results: [],
        group: null,
        standing: null,
      });
    }
    const team = teams.get(match.team.key);
    if (match.played) {
      team.results.push(match);
    } else if (
      !match.postponed &&
      match.kickoff &&
      Date.parse(match.kickoff) >= now - IN_PROGRESS_MS
    ) {
      team.upcoming.push(match);
    }
    // The group of its latest championship match gives the team's standing.
    if (match.group?.championship && (match.played || !match.postponed)) {
      team.group = match.group;
    }
  }
  return [...teams.values()]
    .map((team) => ({
      ...team,
      next: team.upcoming[0] ?? null,
      last: team.results.at(-1) ?? null,
    }))
    .sort((a, b) => a.key.localeCompare(b.key, 'fr', { numeric: true }));
}

/**
 * @param {object} options
 * @param {import('@gladysassistant/integration-sdk').GladysIntegration} options.gladys
 * @param {{ load(): Promise<object|null>, save(value: object): Promise<void> }} [options.store]
 * @param {typeof fetch} [options.fetchImpl] HTTP client (stubbed in the tests)
 * @param {() => number} [options.now]
 * @param {() => void} [options.onUpdate] called after every successful refresh
 */
export function createClubService({
  gladys,
  store = createMemoryStore(),
  fetchImpl,
  now = () => Date.now(),
  onUpdate = () => {},
}) {
  let snapshot = null;
  let lastRefreshAt = null;
  let lastAttemptAt = null;
  let lastError = null;
  let memory;
  let clubCache = null;
  let inFlight = null;
  const http = fetchImpl ? { fetchImpl } : undefined;

  async function loadStandings(teams) {
    // Only the created teams: the others are not shown anywhere.
    const groups = new Map();
    for (const team of teams) {
      if (!team.group) continue;
      const { competitionId, phase, group } = team.group;
      groups.set(`${competitionId}/${phase}/${group}`, team.group);
    }
    const standings = [];
    for (const group of groups.values()) {
      try {
        standings.push(...(await fetchStandings(group, http)));
      } catch (err) {
        // Not fatal: the matches are what matters, the rank waits.
        logger.debug(`Standings unavailable for ${JSON.stringify(group)}: ${err.message}`);
      }
    }
    return standings;
  }

  async function fireEvents(clubId, matches, config) {
    if (memory === undefined) memory = await store.load();
    const result = detectEvents(memory, matches, {
      clubId,
      now: now(),
      reminderHours: config.reminder_hours,
    });
    // Save first: an event the core refused is not worth repeating.
    if (JSON.stringify(result.memory) !== JSON.stringify(memory)) {
      memory = result.memory;
      await store.save(memory);
    }
    for (const event of result.events) {
      const device = teamDeviceId(gladys, clubId, event.match.team);
      try {
        await gladys.publishSceneEvent(event.key, eventData(event, device, now()));
      } catch (err) {
        logger.warn(`Scene event ${event.key} refused: ${err.message}`);
      }
    }
    return result.events;
  }

  async function doRefresh(config) {
    lastAttemptAt = now();
    if (!config.club_id) {
      snapshot = null;
      lastError = 'no_club';
      await gladys.setConnectionStatus(false, errorMessage('no_club')).catch(() => {});
      return { configured: false };
    }
    try {
      let club = clubCache?.id === config.club_id ? clubCache : null;
      if (!club) {
        try {
          club = { ...(await fetchClub(config.club_id, http)), id: config.club_id };
          clubCache = club;
        } catch (err) {
          if (err.reason === 'not_found') throw err;
          // The club page only gives the name: the matches still come.
          const name = `Club ${config.club_id}`;
          club = { id: config.club_id, name, shortName: name, logo: null };
        }
      }
      const matches = await fetchClubMatches(config.club_id, http);
      const teams = summarizeTeams(matches, now());
      snapshot = { club, teams, matches };

      const standings = await loadStandings(createdTeams(gladys, snapshot));
      for (const team of teams) {
        team.standing =
          standings.find((row) => row.clubId === config.club_id && row.teamKey === team.key) ??
          null;
      }

      await publishStates();
      const events = await fireEvents(config.club_id, matches, config);
      lastRefreshAt = now();
      lastError = null;
      await gladys.setConnectionStatus(true).catch(() => {});
      onUpdate();
      logger.info(
        `Club ${config.club_id}: ${teams.length} teams, ${matches.length} matches, ${events.length} events`,
      );
      return {
        configured: true,
        teams: teams.length,
        upcoming: teams.reduce((count, team) => count + team.upcoming.length, 0),
        events: events.length,
      };
    } catch (err) {
      lastError = err instanceof FffApiError ? err.reason : 'unavailable';
      await gladys.setConnectionStatus(false, errorMessage(lastError)).catch(() => {});
      throw err;
    }
  }

  /** States of every created team (also after a device creation). */
  async function publishStates() {
    const states = buildStates(gladys, snapshot, now());
    if (states.length > 0) {
      await gladys.publishChangedStates(states, { heartbeat: STATE_HEARTBEAT_MS });
    }
  }

  return {
    /** Fetch the club now. Concurrent calls share the same request. */
    refresh(config) {
      if (!inFlight) {
        inFlight = doRefresh(config).finally(() => {
          inFlight = null;
        });
      }
      return inFlight;
    },
    /** Whether the refresh interval of the config has elapsed. */
    isDue(config) {
      if (lastAttemptAt === null) return true;
      const interval =
        lastError === null
          ? config.poll_frequency * 1000
          : Math.min(config.poll_frequency * 1000, RETRY_DELAY_MS);
      return now() - lastAttemptAt >= interval - DUE_TOLERANCE_MS;
    },
    publishStates,
    snapshot: () => snapshot,
    lastError: () => lastError,
    lastRefreshAt: () => lastRefreshAt,
  };
}
