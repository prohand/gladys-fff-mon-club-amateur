// -----------------------------------------------------------------------------
// Scene triggers: what HAPPENED to the club's matches since the last refresh.
//
//   - match_result       a final score was published
//   - match_upcoming     a match kicks off within `reminder_hours`
//   - match_rescheduled  a fixture moved (new date or time) or was postponed
//
// The FFF API has no push: events come from comparing each refresh with what
// the integration already announced. That memory is persisted (src/store.js),
// so a restart neither repeats an event nor replays the whole season. The
// very first refresh of a club only takes the baseline: it fires nothing.
// -----------------------------------------------------------------------------

export const SCENE_TRIGGERS = {
  MATCH_RESULT: 'match_result',
  MATCH_UPCOMING: 'match_upcoming',
  MATCH_RESCHEDULED: 'match_rescheduled',
};

// Every key the code fires: each one is declared in the manifest (tested).
export const SCENE_TRIGGER_KEYS = Object.values(SCENE_TRIGGERS);

// Ids remembered per list: a season of a big club stays far below.
const MEMORY_CAP = 2000;

/** Memory of a club nothing was announced for yet. */
export function emptyMemory(clubId = '') {
  return { clubId, seeded: false, results: [], reminders: [], kickoffs: {} };
}

const reminderKey = (match) => `${match.id}@${match.kickoff}`;

function isWithinReminder(match, now, reminderHours) {
  if (match.played || match.postponed || !match.kickoff) return false;
  const delay = Date.parse(match.kickoff) - now;
  return delay > 0 && delay <= reminderHours * 3_600_000;
}

/**
 * Compare the matches with the memory.
 * @param {object} memory what was already announced (see emptyMemory)
 * @param {object[]} matches normalized matches of the club (src/fff.js)
 * @returns {{ memory: object, events: { key: string, match: object, previousKickoff?: string|null }[] }}
 */
export function detectEvents(memory, matches, { clubId, now = Date.now(), reminderHours = 24 }) {
  const base = memory?.clubId === clubId && memory.seeded ? memory : emptyMemory(clubId);
  const results = new Set(base.results);
  const reminders = new Set(base.reminders);
  const kickoffs = {};
  const events = [];

  for (const match of matches) {
    if (match.played) {
      if (!results.has(match.id)) {
        results.add(match.id);
        if (base.seeded) events.push({ key: SCENE_TRIGGERS.MATCH_RESULT, match });
      }
      continue;
    }
    // Upcoming: remember its kick-off to spot a later change.
    kickoffs[match.id] = match.kickoff;
    if (
      base.seeded &&
      Object.hasOwn(base.kickoffs, match.id) &&
      base.kickoffs[match.id] !== match.kickoff
    ) {
      events.push({
        key: SCENE_TRIGGERS.MATCH_RESCHEDULED,
        match,
        previousKickoff: base.kickoffs[match.id],
      });
    }
    if (isWithinReminder(match, now, reminderHours) && !reminders.has(reminderKey(match))) {
      reminders.add(reminderKey(match));
      if (base.seeded) events.push({ key: SCENE_TRIGGERS.MATCH_UPCOMING, match });
    }
  }

  return {
    memory: {
      clubId,
      seeded: true,
      results: [...results].slice(-MEMORY_CAP),
      reminders: [...reminders].slice(-MEMORY_CAP),
      kickoffs,
    },
    events,
  };
}

/**
 * The `data` of a scene event: flat, only keys declared as `fields` or
 * `variables` of the trigger in the manifest (the core drops the others).
 * @param {string} teamDevice external_id of the team device (the `team` filter)
 */
export function eventData(event, teamDevice, now = Date.now()) {
  const { match } = event;
  const common = {
    team: teamDevice,
    team_name: match.team.label,
    opponent: match.opponent,
    competition: match.competition,
  };
  switch (event.key) {
    case SCENE_TRIGGERS.MATCH_RESULT:
      return {
        ...common,
        side: match.side,
        outcome: match.outcome,
        score: `${match.goalsFor}-${match.goalsAgainst}`,
        goals_for: match.goalsFor,
        goals_against: match.goalsAgainst,
      };
    case SCENE_TRIGGERS.MATCH_UPCOMING:
      return {
        ...common,
        side: match.side,
        kickoff: match.kickoff,
        venue: match.venue,
        hours_left: Math.max(0, Math.round((Date.parse(match.kickoff) - now) / 3_600_000)),
      };
    case SCENE_TRIGGERS.MATCH_RESCHEDULED:
      return {
        ...common,
        previous_kickoff: event.previousKickoff ?? '',
        new_kickoff: match.kickoff ?? '',
        // A filter of the trigger: 'postponed' (no new date yet) or 'moved'.
        change: match.postponed ? 'postponed' : 'moved',
      };
    default:
      throw new Error(`Unknown scene trigger: ${event.key}`);
  }
}
