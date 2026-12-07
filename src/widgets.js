// -----------------------------------------------------------------------------
// Dashboard widget (manifest `widgets`, Gladys 5.1+): `club_matches`.
//
// The essentials of the club at a glance: the next matches (card list, with a
// link to the match page on the FFF website), the last results (status rows,
// green / grey / red) and a refresh button. An optional `team` setting narrows
// the card to one team. The content is read from the service snapshot: no API
// call when a dashboard opens. Check it with `validateWidgetContent` (tests).
// -----------------------------------------------------------------------------

import { createLogger, WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { findTeamByDevice } from './devices/index.js';
import { formatKickoff, text, truncate, versus } from './format.js';

const logger = createLogger({ name: 'widgets' });

// Widget key, as declared in the manifest `widgets` field.
export const CLUB_MATCHES_WIDGET = 'club_matches';

// Keys of the `button` actions of the content.
const ACTIONS = { REFRESH: 'refresh' };

const MAX_UPCOMING = 6;
const MAX_RESULTS = 4;

const SIDE_BADGE = {
  home: { text: text('Home', 'Domicile', 'Heim', 'Local'), color: WIDGET_COLORS.PRIMARY },
  away: { text: text('Away', 'Extérieur', 'Auswärts', 'Visitante'), color: WIDGET_COLORS.NEUTRAL },
};

const OUTCOME_COLOR = {
  win: WIDGET_COLORS.SUCCESS,
  draw: WIDGET_COLORS.NEUTRAL,
  loss: WIDGET_COLORS.DANGER,
};

// Short texts: a caption holds 80 characters.
const WIDGET_ERRORS = {
  no_club: text(
    'Enter your club number in the configuration.',
    'Saisissez le numéro de votre club dans la configuration.',
    'Vereinsnummer in der Konfiguration eingeben.',
    'Introduzca el número de su club en la configuración.',
  ),
  not_found: text(
    'Club not found: check its number.',
    'Club introuvable : vérifiez son numéro.',
    'Verein nicht gefunden: Nummer prüfen.',
    'Club no encontrado: compruebe su número.',
  ),
  refused: text(
    'The FFF website refused the last refresh.',
    'Le site de la FFF a refusé le dernier rafraîchissement.',
    'Die FFF-Website hat die letzte Aktualisierung abgelehnt.',
    'La web de la FFF rechazó la última actualización.',
  ),
  unavailable: text(
    'The FFF website did not answer the last refresh.',
    "Le site de la FFF n'a pas répondu au dernier rafraîchissement.",
    'Die FFF-Website hat bei der letzten Aktualisierung nicht geantwortet.',
    'La web de la FFF no respondió en la última actualización.',
  ),
};

const NO_MATCH = text(
  'No match scheduled.',
  'Aucun match programmé.',
  'Kein Spiel angesetzt.',
  'Ningún partido programado.',
);

function upcomingCard(match, language, showTeam) {
  const when = formatKickoff(match.kickoff, language);
  return {
    title: truncate(`${match.homeName} – ${match.awayName}`, 60),
    subtitle: truncate(showTeam ? `${when} · ${match.team.label}` : when, 60),
    date: match.kickoff,
    badge: SIDE_BADGE[match.side],
    description: [match.competition, match.matchday, match.venue].filter(Boolean).join('\n'),
    links: [{ url: match.url, label: 'fff.fr' }],
  };
}

function resultRow(match, showTeam) {
  const label = showTeam ? `${match.team.label} ${versus(match)}` : versus(match);
  return {
    label: truncate(label, 40),
    value: `${match.goalsFor}-${match.goalsAgainst}`,
    color: OUTCOME_COLOR[match.outcome] ?? WIDGET_COLORS.NEUTRAL,
  };
}

/** Widget content, from the service snapshot. */
export function buildClubMatchesContent(gladys, { snapshot, lastError, settings = {}, language }) {
  const components = [];
  if (!snapshot) {
    components.push({
      type: 'text',
      variant: 'body',
      text: WIDGET_ERRORS[lastError] ?? WIDGET_ERRORS.unavailable,
    });
    return { ttl_seconds: 60, components };
  }

  const team = settings.team ? findTeamByDevice(gladys, snapshot, settings.team) : undefined;
  const teams = team ? [team] : snapshot.teams;
  const showTeam = !team;
  const title = team ? `${snapshot.club.shortName} – ${team.label}` : snapshot.club.shortName;
  components.push({ type: 'text', variant: 'heading', text: truncate(title, 40) });
  if (lastError) {
    components.push({ type: 'text', variant: 'caption', text: WIDGET_ERRORS[lastError] });
  }

  const upcoming = teams
    .flatMap((t) => t.upcoming)
    .sort((a, b) => a.kickoff.localeCompare(b.kickoff))
    .slice(0, MAX_UPCOMING);
  if (upcoming.length > 0) {
    components.push({
      type: 'card-list',
      display: 'list',
      items: upcoming.map((match) => upcomingCard(match, language, showTeam)),
    });
  } else if (!lastError) {
    components.push({ type: 'text', variant: 'caption', text: NO_MATCH });
  }

  const results = teams
    .flatMap((t) => t.results)
    .sort((a, b) => (b.kickoff ?? '').localeCompare(a.kickoff ?? ''))
    .slice(0, MAX_RESULTS);
  if (results.length > 0) {
    components.push({ type: 'status', items: results.map((m) => resultRow(m, showTeam)) });
  }

  components.push({
    type: 'button',
    label: text('Refresh', 'Rafraîchir', 'Aktualisieren', 'Actualizar'),
    icon: 'refresh-cw',
    style: 'secondary',
    action: { key: ACTIONS.REFRESH },
  });

  // Fresh data nudges the widget (see index.js): the TTL is a safety net.
  return { ttl_seconds: 900, components };
}

export const WIDGETS = {
  [CLUB_MATCHES_WIDGET]: {
    async get(gladys, { settings, language, service }) {
      logger.debug(`onWidgetGet <- ${CLUB_MATCHES_WIDGET}`);
      return buildClubMatchesContent(gladys, {
        snapshot: service.snapshot(),
        lastError: service.lastError(),
        settings,
        language,
      });
    },

    // After a successful action the core drops the cached content and every
    // open dashboard refetches it.
    async action(gladys, { actionKey, service, config }) {
      logger.info(`onWidgetAction <- ${CLUB_MATCHES_WIDGET}.${actionKey}`);
      if (actionKey !== ACTIONS.REFRESH) {
        throw new Error(`Unknown widget action: ${actionKey}`);
      }
      const result = await service.refresh(config);
      if (!result.configured) return WIDGET_ERRORS.no_club;
      return text(
        `Up to date: ${result.upcoming} upcoming matches.`,
        `À jour : ${result.upcoming} matchs à venir.`,
        `Aktuell: ${result.upcoming} anstehende Spiele.`,
        `Actualizado: ${result.upcoming} partidos por jugar.`,
      );
    },
  },
};

/**
 * Freshness nudge: ask the core to re-pull every widget now (rate-limited
 * core-side, dropped silently while disconnected).
 */
export function refreshWidgets(gladys) {
  for (const key of Object.keys(WIDGETS)) {
    gladys.requestWidgetRefresh(key);
  }
}
