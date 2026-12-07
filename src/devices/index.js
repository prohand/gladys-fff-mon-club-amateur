// -----------------------------------------------------------------------------
// Device registry.
//
// The integration has one device type, the team (./team.js), and one device
// per team the club engages this season. This module turns a club snapshot
// (src/service.js) into the discovery payload and the states to publish, and
// routes a Gladys device back to its team.
// -----------------------------------------------------------------------------

import { DEVICE_TYPE, buildTeamDevice, teamIds, teamStates } from './team.js';

export { DEVICE_TYPE };

/**
 * Discovery payload: one device per team of the snapshot.
 * @param {object|null} snapshot `{ club, teams }`, null before the first fetch
 */
export function buildDiscoveredDevices(gladys, snapshot) {
  if (!snapshot) return [];
  return snapshot.teams.map((team) => buildTeamDevice(gladys, snapshot.club, team));
}

/** The team of a device external_id, or undefined. */
export function findTeamByDevice(gladys, snapshot, externalId) {
  if (!snapshot || !externalId) return undefined;
  return snapshot.teams.find(
    (team) => teamIds(gladys, snapshot.club.id, team.key).device === externalId,
  );
}

/** Device external_id of a team. */
export function teamDeviceId(gladys, clubId, team) {
  return teamIds(gladys, clubId, team.key).device;
}

/**
 * Teams whose device the user created in Gladys (the others are only offered
 * in the Discovery screen: nothing to publish for them).
 */
export function createdTeams(gladys, snapshot) {
  if (!snapshot) return [];
  const created = new Set((gladys.devices ?? []).map((device) => device.external_id));
  return snapshot.teams.filter((team) => created.has(teamDeviceId(gladys, snapshot.club.id, team)));
}

/** States of every created team, in the `publishStates` format. */
export function buildStates(gladys, snapshot, now = Date.now()) {
  return createdTeams(gladys, snapshot).flatMap((team) =>
    teamStates(gladys, snapshot.club.id, team, now),
  );
}
