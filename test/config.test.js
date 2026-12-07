import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConfig, DEFAULT_CONFIG } from '../src/config.js';

test('normalizeConfig returns the defaults when called with no argument', () => {
  assert.deepEqual(normalizeConfig(), DEFAULT_CONFIG);
});

test('normalizeConfig extracts the club number from what the user pasted', () => {
  assert.equal(normalizeConfig({ club_id: '503959' }).club_id, '503959');
  assert.equal(
    normalizeConfig({ club_id: 'https://www.fff.fr/competition/club/503959-u-s-hindisheim/' })
      .club_id,
    '503959',
  );
  assert.equal(normalizeConfig({ club_id: 'not a number' }).club_id, '');
});

test('normalizeConfig coerces numeric strings coming from a form', () => {
  const config = normalizeConfig({ poll_frequency: '3600', reminder_hours: '48' });
  assert.equal(config.poll_frequency, 3600);
  assert.equal(config.reminder_hours, 48);
});

test('normalizeConfig keeps the numbers within their bounds', () => {
  assert.equal(normalizeConfig({ poll_frequency: 5 }).poll_frequency, 600);
  assert.equal(normalizeConfig({ poll_frequency: 'abc' }).poll_frequency, 1800);
  assert.equal(normalizeConfig({ reminder_hours: 0 }).reminder_hours, 1);
  assert.equal(normalizeConfig({ reminder_hours: 1000 }).reminder_hours, 168);
});
