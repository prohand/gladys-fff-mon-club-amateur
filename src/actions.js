// -----------------------------------------------------------------------------
// Manifest actions: the buttons of the Configuration screen (`actions`).
//
//   - test_connection  fetch the club now and say what was found
//
// The resolved message is shown under the button; a thrown error too.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { FffApiError } from './fff.js';
import { errorMessage } from './service.js';
import { text } from './format.js';

const logger = createLogger({ name: 'actions' });

export const ACTIONS = {
  async test_connection(gladys, { service, config }) {
    logger.info('Action test_connection');
    let result;
    try {
      result = await service.refresh(config);
    } catch (err) {
      if (err instanceof FffApiError) return errorMessage(err.reason);
      throw err;
    }
    if (!result.configured) return errorMessage('no_club');
    const club = service.snapshot().club.name;
    return text(
      `${club}: ${result.teams} teams, ${result.upcoming} upcoming matches. Add the teams from the Discovery tab.`,
      `${club} : ${result.teams} équipes, ${result.upcoming} matchs à venir. Ajoutez les équipes depuis l'onglet Découverte.`,
      `${club}: ${result.teams} Mannschaften, ${result.upcoming} anstehende Spiele. Fügen Sie die Mannschaften im Tab „Entdecken“ hinzu.`,
      `${club}: ${result.teams} equipos, ${result.upcoming} partidos por jugar. Añada los equipos desde la pestaña Descubrimiento.`,
    );
  },
};
