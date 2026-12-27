# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.1.2] - 2026-12-27

### Fixed

- Memory growth: the date formatters are now reused instead of being created again for every date, which could fill the memory of the container over time.

## [1.1.1] - 2026-12-22

- Maintenance release, no functional change.

## [1.1.0] - 2026-12-07

### Added

- First version of the FFF – mon club amateur integration, created from the Gladys JavaScript template.
- One device per team of the club, read from the public FFF competitions API: next match, days to next match, last result, goals scored and conceded, rank and points in the championship group.
- Configuration by FFF club number (the bare number or the club page address), refresh interval and match reminder delay; a "Test the club number" button.
- Scene triggers `match_result`, `match_upcoming` and `match_rescheduled`, with a memory kept in `/data` so a restart never repeats an event.
- Scene actions `refresh`, `get_next_match` and `get_last_result`.
- Dashboard widget `club_matches`: next matches, last results and a refresh button, for the whole club or one team.
- Documentation in English, French, German and Spanish, and a cover image.

### Changed

- `@gladysassistant/integration-sdk` checked at its latest version (0.16.1, already the template's).
- The manifest declares the `cloud` transport only and `countries: ["FR"]` (Gladys 5.3.0 or later).

### Removed

- The template's demonstration devices (weather station, switch, light, plug, motion sensor, camera), the Open-Meteo example and their manifest entries, tests and documentation.

[Unreleased]: https://github.com/prohand/gladys-fff-mon-club-amateur/compare/v1.1.2...HEAD
[1.1.2]: https://github.com/prohand/gladys-fff-mon-club-amateur/compare/v1.1.1...v1.1.2
[1.1.1]: https://github.com/prohand/gladys-fff-mon-club-amateur/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/prohand/gladys-fff-mon-club-amateur/releases/tag/v1.1.0
