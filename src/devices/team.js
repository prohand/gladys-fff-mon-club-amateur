// -----------------------------------------------------------------------------
// Device type: TEAM
//
// One Gladys device per team of the club (Seniors 1, U13 2...), like the
// FFHandball integration does for handball: next match, last result and
// standing in the group, all read-only. The values come from the club matches
// fetched once for every team (src/service.js), never from a per-device poll.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
} from '@gladysassistant/integration-sdk';
import { daysUntil, formatKickoff, versus } from '../format.js';

export const DEVICE_TYPE = 'team';

// Feature keys: part of the external ids, never rename them.
export const FEATURE = {
  NEXT_MATCH: 'next-match',
  DAYS_TO_NEXT_MATCH: 'days-to-next-match',
  LAST_RESULT: 'last-result',
  LAST_GOALS_FOR: 'last-goals-for',
  LAST_GOALS_AGAINST: 'last-goals-against',
  RANK: 'rank',
  POINTS: 'points',
};

// Placeholder of a text feature with nothing to show (no match scheduled).
export const NO_VALUE = '—';

/**
 * External ids of a team. The platform id is the club number plus the team
 * key (category + team number): stable from one season to the next.
 */
export function teamIds(gladys, clubId, teamKey) {
  return gladys.externalIds(DEVICE_TYPE, `${clubId}-${teamKey}`);
}

/** Device name shown in Gladys: "US Hindisheim – Seniors 1". */
export function teamDeviceName(club, team) {
  return `${club.shortName} – ${team.label}`;
}

const text = (name, externalId) => ({
  name,
  external_id: externalId,
  category: DEVICE_FEATURE_CATEGORIES.TEXT,
  type: DEVICE_FEATURE_TYPES.TEXT.TEXT,
  min: 0,
  max: 0,
  read_only: true,
  has_feedback: false,
  keep_history: false,
});

const counter = (name, externalId, max) => ({
  name,
  external_id: externalId,
  category: DEVICE_FEATURE_CATEGORIES.COUNTER_SENSOR,
  type: DEVICE_FEATURE_TYPES.SENSOR.INTEGER,
  min: 0,
  max,
  read_only: true,
  has_feedback: false,
  keep_history: true,
});

/** Discovery payload of one team. */
export function buildTeamDevice(gladys, club, team) {
  const ids = teamIds(gladys, club.id, team.key);
  return {
    name: teamDeviceName(club, team),
    external_id: ids.device,
    // Refreshed by the integration's own timer (one API call for every team):
    // Gladys must not poll each device.
    should_poll: false,
    features: [
      text('Next match', ids.feature(FEATURE.NEXT_MATCH)),
      {
        name: 'Days to next match',
        external_id: ids.feature(FEATURE.DAYS_TO_NEXT_MATCH),
        category: DEVICE_FEATURE_CATEGORIES.DURATION,
        type: DEVICE_FEATURE_TYPES.DURATION.INTEGER,
        unit: DEVICE_FEATURE_UNITS.DAYS,
        min: 0,
        max: 365,
        read_only: true,
        has_feedback: false,
        keep_history: false,
      },
      text('Last result', ids.feature(FEATURE.LAST_RESULT)),
      counter('Goals scored (last match)', ids.feature(FEATURE.LAST_GOALS_FOR), 99),
      counter('Goals conceded (last match)', ids.feature(FEATURE.LAST_GOALS_AGAINST), 99),
      counter('Rank', ids.feature(FEATURE.RANK), 50),
      counter('Points', ids.feature(FEATURE.POINTS), 300),
    ],
  };
}

/**
 * States of one team, in the `publishStates` format. A value the FFF does not
 * give (no standing for a cup-only team) is left out, never sent as 0.
 */
export function teamStates(gladys, clubId, team, now = Date.now()) {
  const ids = teamIds(gladys, clubId, team.key);
  const states = [];
  const push = (feature, value) => {
    const id = ids.feature(feature);
    if (typeof value === 'string') {
      states.push({ device_feature_external_id: id, text: value });
    } else if (Number.isFinite(value)) {
      states.push({ device_feature_external_id: id, state: value });
    }
  };

  const { next, last, standing } = team;
  push(
    FEATURE.NEXT_MATCH,
    next ? `${formatKickoff(next.kickoff, 'fr')} · ${versus(next)}` : NO_VALUE,
  );
  if (next) push(FEATURE.DAYS_TO_NEXT_MATCH, Math.max(0, daysUntil(next.kickoff, now)));
  push(
    FEATURE.LAST_RESULT,
    last ? `${last.goalsFor}-${last.goalsAgainst} ${versus(last)}` : NO_VALUE,
  );
  if (last) {
    push(FEATURE.LAST_GOALS_FOR, last.goalsFor);
    push(FEATURE.LAST_GOALS_AGAINST, last.goalsAgainst);
  }
  if (standing) {
    push(FEATURE.RANK, standing.rank);
    push(FEATURE.POINTS, standing.points);
  }
  return states;
}
