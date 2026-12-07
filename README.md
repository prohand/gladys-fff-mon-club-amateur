# FFF – mon club amateur

Matches, results and standings of the teams of a French amateur football club, in Gladys: one device per team (next match, last result, rank), scene triggers (result published, match coming up, match rescheduled), scene actions and a dashboard widget. Data from the public competitions API of the French Football Federation (FFF), modelled on the FFHandball integration.

_Matchs, résultats et classements des équipes de votre club de football amateur, dans Gladys._

An external integration for [Gladys Assistant](https://gladysassistant.com), built with the official SDK [`@gladysassistant/integration-sdk`](https://github.com/GladysAssistant/integration-sdk-js) (`^0.16.1`), from the [official JavaScript template](https://github.com/GladysAssistant/integration-template-js).

> Status: first version. Follow the progress in the [issues](https://github.com/prohand/gladys-fff-mon-club-amateur/issues).

## Install

From Gladys: **Integrations** → external integrations store → **FFF – mon club amateur** → **Install**.

User documentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

## Develop

```bash
npm install
npm test
npm run lint
npm run format:check
```

Code map: `src/fff.js` (FFF API client and match parsing), `src/service.js` (refresh, states, events), `src/devices/team.js` (team device), `src/events.js` (scene triggers), `src/scenes.js`, `src/widgets.js`, `src/actions.js`. The tests use the SDK's fake Gladys and recorded API payloads (`test/fixtures.js`): they never touch the network.

Edit in the browser: https://github.dev/prohand/gladys-fff-mon-club-amateur · Open in a codespace: https://codespaces.new/prohand/gladys-fff-mon-club-amateur

The Docker image is published by the **Release** workflow as `ghcr.io/prohand/gladys-fff-mon-club-amateur:1.0.0`. SDK reference: [SDK README](https://github.com/GladysAssistant/integration-sdk-js#readme). Manifest and release process: [template README](https://github.com/GladysAssistant/integration-template-js#readme).

## License

[Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0)
