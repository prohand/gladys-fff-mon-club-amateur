// -----------------------------------------------------------------------------
// Texts shown to the user: multi-language objects and date formatting.
//
// Gladys picks the language of a `{ en, fr, de, es }` object itself (action
// messages, connection status, widget texts); dates are formatted here, in
// French local time, the time zone of every FFF match.
// -----------------------------------------------------------------------------

import { FFF_TIME_ZONE } from './fff.js';
import { dateFormatter } from './dateFormatter.js';

export const LANGUAGES = ['en', 'fr', 'de', 'es'];

const LOCALES = { en: 'en-GB', fr: 'fr-FR', de: 'de-DE', es: 'es-ES' };

/** Build a multi-language text. */
export function text(en, fr, de, es) {
  return { en, fr, de, es };
}

/**
 * Short kick-off text: "dim. 14/12 15:00" (fr), "Sun 14/12 15:00" (en).
 * @param {string|null} iso kick-off instant
 * @param {string} [language] Gladys language code
 */
export function formatKickoff(iso, language = 'fr') {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const locale = LOCALES[language] ?? LOCALES.fr;
  const day = dateFormatter(locale, {
    timeZone: FFF_TIME_ZONE,
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
  }).format(date);
  const time = dateFormatter(locale, {
    timeZone: FFF_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
  return `${day.replace(',', '')} ${time}`;
}

/**
 * Days between today and the kick-off, counted in French calendar days:
 * 0 on match day, 1 the day before.
 */
export function daysUntil(iso, now = Date.now()) {
  const dayNumber = (ms) => {
    const [year, month, day] = dateFormatter('en-CA', {
      timeZone: FFF_TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .format(new Date(ms))
      .split('-')
      .map(Number);
    return Date.UTC(year, month - 1, day) / 86_400_000;
  };
  return dayNumber(Date.parse(iso)) - dayNumber(now);
}

/** "vs FC X" at home, "@ FC X" away: readable in every language. */
export function versus(match) {
  return `${match.side === 'home' ? 'vs' : '@'} ${match.opponent}`;
}

/** Cut a text to a length budget, with an ellipsis. */
export function truncate(value, max) {
  const string = String(value ?? '');
  return string.length <= max ? string : `${string.slice(0, max - 1).trimEnd()}…`;
}
