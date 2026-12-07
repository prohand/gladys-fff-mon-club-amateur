// -----------------------------------------------------------------------------
// Entry point of the FFF – mon club amateur integration.
//
// SDK wiring only: every handler is registered BEFORE connect(), the work lives
// in src/. One club service (src/service.js) reads the club matches on its own
// timer and feeds the team devices, the scene triggers, the scene actions and
// the dashboard widget.
//
// The SDK reads GLADYS_HOST_API_URL, GLADYS_INTEGRATION_TOKEN and
// GLADYS_INTEGRATION_SELECTOR from the container environment.
// -----------------------------------------------------------------------------

import { GladysIntegration, logger } from '@gladysassistant/integration-sdk';
import { normalizeConfig } from './src/config.js';
import { buildDiscoveredDevices } from './src/devices/index.js';
import { createClubService } from './src/service.js';
import { createFileStore } from './src/store.js';
import { ACTIONS } from './src/actions.js';
import { SCENE_ACTIONS } from './src/scenes.js';
import { WIDGETS, refreshWidgets } from './src/widgets.js';

// The timer only checks whether a refresh is due: the interval itself is the
// `poll_frequency` of the config, changeable at any time.
const TICK_MS = 60_000;

const gladys = new GladysIntegration();
let config = normalizeConfig();
let timer = null;

const service = createClubService({
  gladys,
  store: createFileStore(),
  onUpdate: () => refreshWidgets(gladys),
});

async function refreshNow() {
  try {
    await service.refresh(config);
  } catch (err) {
    // Already reported through the connection status; retried later.
    logger.warn(`Refresh failed: ${err.message}`);
  }
}

async function publishDevices() {
  await gladys.publishDiscoveredDevices(buildDiscoveredDevices(gladys, service.snapshot()));
}

function startTimer() {
  stopTimer();
  timer = setInterval(() => {
    if (service.isDue(config)) refreshNow();
  }, TICK_MS);
}

function stopTimer() {
  if (timer) clearInterval(timer);
  timer = null;
}

// --- Discovery: one device per team of the club ------------------------------
gladys.onScanRequest(async () => {
  await refreshNow();
  await publishDevices();
});

// A team device was just added or edited: the SDK forgot its published values,
// give them back right away (the standing follows at the next refresh).
gladys.onDeviceCreated(() => service.publishStates());
gladys.onDeviceUpdated(() => service.publishStates());

// --- Configuration screen button ---------------------------------------------
for (const [key, handler] of Object.entries(ACTIONS)) {
  gladys.onAction(key, (fields) => handler(gladys, { fields, service, config }));
}

// --- Scene actions -----------------------------------------------------------
// Scene TRIGGERS need no handler: the service fires them (src/events.js).
for (const [key, handler] of Object.entries(SCENE_ACTIONS)) {
  gladys.onSceneAction(key, (fields) => handler(gladys, { fields, service, config }));
}

// --- Dashboard widget --------------------------------------------------------
for (const [key, widget] of Object.entries(WIDGETS)) {
  gladys.onWidgetGet(key, (request) => widget.get(gladys, { ...request, service, config }));
  gladys.onWidgetAction(key, (actionKey, params, { settings }) =>
    widget.action(gladys, { actionKey, params, settings, service, config }),
  );
}

// --- Configuration updated ---------------------------------------------------
gladys.onConfigUpdated(async (newConfig) => {
  config = normalizeConfig(newConfig);
  await refreshNow();
  await publishDevices();
  refreshWidgets(gladys);
});

// --- Connection lifecycle ----------------------------------------------------
gladys.on('connected', async () => {
  try {
    config = normalizeConfig(await gladys.getConfig());
    await refreshNow();
    await publishDevices();
    // Nudges sent while disconnected were dropped: re-sync open dashboards.
    refreshWidgets(gladys);
    startTimer();
  } catch (err) {
    logger.error('Post-connection initialization failed', err);
  }
});

gladys.on('disconnected', () => stopTimer());

gladys.handleShutdown(() => stopTimer());

logger.info('Starting FFF – mon club amateur...');
gladys.connect().catch((err) => {
  logger.error('Initial connection failed', err);
  process.exit(1);
});
