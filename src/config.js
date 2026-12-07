// -----------------------------------------------------------------------------
// Integration configuration.
//
// Filled in by the user from the `config_schema` of the manifest; fetched with
// `gladys.getConfig()` and pushed again on every change (`onConfigUpdated`).
// This module provides the defaults and normalizes the received object, so the
// rest of the code never deals with `undefined` or numbers typed as strings.
// -----------------------------------------------------------------------------

import { parseClubId } from './fff.js';

// Bounds of the refresh interval, in seconds. The FFF data moves a few times a
// weekend: ten minutes is plenty, and spares a public API.
export const POLL_FREQUENCY_MIN = 600;
export const POLL_FREQUENCY_MAX = 86_400;

// Defaults: they MUST match the `default` values of the manifest config_schema.
export const DEFAULT_CONFIG = {
  // FFF club number (in the club page URL on fff.fr). No default: required.
  club_id: '',
  // Seconds between two refreshes of the club matches.
  poll_frequency: 1800,
  // How long before kick-off the `match_upcoming` scene trigger fires.
  reminder_hours: 24,
};

function boundedNumber(value, fallback, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

/**
 * Merge the user config with the defaults.
 * @param {Record<string, unknown>} raw config returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  return {
    ...DEFAULT_CONFIG,
    ...raw,
    // Accept the bare number, the "503959-u-s-hindisheim" slug or the URL.
    club_id: parseClubId(raw.club_id) ?? '',
    poll_frequency: boundedNumber(
      raw.poll_frequency,
      DEFAULT_CONFIG.poll_frequency,
      POLL_FREQUENCY_MIN,
      POLL_FREQUENCY_MAX,
    ),
    reminder_hours: boundedNumber(raw.reminder_hours, DEFAULT_CONFIG.reminder_hours, 1, 168),
  };
}
