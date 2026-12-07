// -----------------------------------------------------------------------------
// Persistence of the scene-trigger memory (src/events.js).
//
// The container rootfs is read-only: the only writable place is the `/data`
// volume (`DATA_DIR` overrides it for development). A missing or unreadable
// file is not an error — it only means "take a new baseline", and a failed
// write is logged: the integration keeps working from memory.
// -----------------------------------------------------------------------------

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createLogger } from '@gladysassistant/integration-sdk';

const logger = createLogger({ name: 'store' });

export const DEFAULT_STATE_FILE = join(process.env.DATA_DIR ?? '/data', 'fff-state.json');

/** In-memory store, for the tests. */
export function createMemoryStore(initial = null) {
  let value = initial;
  return {
    async load() {
      return value;
    },
    async save(next) {
      value = structuredClone(next);
    },
  };
}

/** JSON file store, written atomically (temporary file, then rename). */
export function createFileStore(path = DEFAULT_STATE_FILE) {
  return {
    async load() {
      try {
        return JSON.parse(await readFile(path, 'utf8'));
      } catch (err) {
        if (err.code !== 'ENOENT') logger.warn(`Unreadable state file ${path}: ${err.message}`);
        return null;
      }
    },
    async save(value) {
      try {
        await mkdir(dirname(path), { recursive: true });
        const temporary = `${path}.tmp`;
        await writeFile(temporary, JSON.stringify(value));
        await rename(temporary, path);
      } catch (err) {
        logger.warn(`Cannot write the state file ${path}: ${err.message}`);
      }
    },
  };
}
