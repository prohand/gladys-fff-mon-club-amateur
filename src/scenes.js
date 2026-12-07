// -----------------------------------------------------------------------------
// Scene actions (manifest `scene_actions`, Gladys 5.1+).
//
//   - refresh          fetch the club matches now
//   - get_next_match   the next match of a team, as scene variables
//   - get_last_result  the last result of a team, as scene variables
//
// Each handler receives the RESOLVED fields and returns the declared outputs
// (scalars). "No match" is not a failure: the `found` output says it, and the
// scene author gates the next actions on it. Throwing fails this action only.
// Never fire a scene event from here: a scene bound to it would loop.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { findTeamByDevice } from './devices/index.js';
import { daysUntil, formatKickoff } from './format.js';

const logger = createLogger({ name: 'scenes' });

async function teamOf(gladys, service, config, deviceExternalId) {
  // The scene may run before the first refresh (right after a restart).
  if (!service.snapshot()) await service.refresh(config);
  return findTeamByDevice(gladys, service.snapshot(), deviceExternalId);
}

export const SCENE_ACTIONS = {
  async refresh(gladys, { service, config }) {
    logger.info('Scene action refresh');
    const result = await service.refresh(config);
    return {
      teams: result.teams ?? 0,
      upcoming_matches: result.upcoming ?? 0,
    };
  },

  async get_next_match(gladys, { fields, service, config }) {
    const team = await teamOf(gladys, service, config, fields.team);
    const match = team?.next;
    if (!match) {
      return { found: false };
    }
    return {
      found: true,
      opponent: match.opponent,
      side: match.side,
      kickoff: match.kickoff,
      // French text, ready for a message or a spoken announcement.
      kickoff_text: formatKickoff(match.kickoff, 'fr'),
      days_left: Math.max(0, daysUntil(match.kickoff)),
      venue: match.venue,
      competition: match.competition,
    };
  },

  async get_last_result(gladys, { fields, service, config }) {
    const team = await teamOf(gladys, service, config, fields.team);
    const match = team?.last;
    if (!match) {
      return { found: false };
    }
    return {
      found: true,
      opponent: match.opponent,
      side: match.side,
      score: `${match.goalsFor}-${match.goalsAgainst}`,
      goals_for: match.goalsFor,
      goals_against: match.goalsAgainst,
      outcome: match.outcome,
      competition: match.competition,
    };
  },
};
