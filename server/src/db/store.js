import fs from 'node:fs/promises';
import path from 'node:path';
import { ensureMultiTenantStoreShape } from '../utils/tenant.js';
import { createInitialSeed } from './seedData.js';

const DEFAULT_DATA_FILE = path.resolve(process.cwd(), 'data', 'gymflow.db.json');

export class JsonStore {
  constructor(filePath = process.env.DATA_FILE || DEFAULT_DATA_FILE) {
    this.filePath = path.resolve(filePath);
    this.writeQueue = Promise.resolve();
    this.cache = null;
  }

  async ensureInitialized() {
    if (this.cache) return this.cache;

    try {
      await fs.mkdir(path.dirname(this.filePath), { recursive: true });
      const raw = await fs.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') {
        throw new Error('JSON store inválido.');
      }
      this.cache = ensureMultiTenantStoreShape(parsed);
      return this.cache;
    } catch (err) {
      if (err.code !== 'ENOENT') {
        console.warn(`[JsonStore] Error leyendo ${this.filePath}, regenerando semilla:`, err.message);
      }
      const seed = ensureMultiTenantStoreShape(createInitialSeed());
      await this.#atomicWrite(seed);
      this.cache = seed;
      return this.cache;
    }
  }

  async read() {
    const data = await this.ensureInitialized();
    return structuredClone(data);
  }

  /**
   * Serialized atomic update:
   * mutator receives a cloned draft state and returns { state, result } (or just nextState).
   */
  async update(mutator) {
    const run = this.writeQueue.then(async () => {
      const current = await this.ensureInitialized();
      const draft = structuredClone(current);
      const outcome = await mutator(draft);

      const nextState =
        outcome && typeof outcome === 'object' && 'state' in outcome ? outcome.state : outcome;
      const result =
        outcome && typeof outcome === 'object' && 'result' in outcome ? outcome.result : nextState;

      await this.#atomicWrite(nextState);
      this.cache = nextState;
      return structuredClone(result);
    });

    // Keep queue alive even if one mutator throws a validation AppError
    this.writeQueue = run.catch(() => {});
    return run;
  }

  async resetToSeed() {
    return this.update(() => {
      const seed = ensureMultiTenantStoreShape(createInitialSeed());
      return { state: seed, result: seed };
    });
  }

  async #atomicWrite(payload) {
    try {
      await fs.mkdir(path.dirname(this.filePath), { recursive: true });
      const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
      const serialized = JSON.stringify(payload, null, 2);
      await fs.writeFile(tmpPath, serialized, 'utf8');
      await fs.rename(tmpPath, this.filePath);
    } catch (err) {
      console.error('[JsonStore] Error en escritura atómica:', err);
      throw err;
    }
  }
}

export const store = new JsonStore();
