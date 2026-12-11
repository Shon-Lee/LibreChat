import type { Connection } from 'mongoose';
import logger from '~/config/winston';

const COLLECTION_NAME = 'ceocompanies';
const INDEX_NAME = 'user_1_idempotencyKey_1';
const PARTIAL_FILTER = { idempotencyKey: { $type: 'string' } } as const;

export interface CeoCompanyIndexMigrationResult {
  droppedLegacySparse: boolean;
  ensuredPartial: boolean;
}

/**
 * Replaces the legacy `{ user: 1, idempotencyKey: 1 }` `sparse: true` index on `ceocompanies`
 * (which indexed `{ user, idempotencyKey: null }` and blocked a second keyless company for the same user)
 * with the `partialFilterExpression: { idempotencyKey: { $type: 'string' } }` unique index.
 */
export async function migrateCeoCompanyIndexes(
  connection: Connection,
): Promise<CeoCompanyIndexMigrationResult> {
  const db = connection?.db;
  if (!db) {
    return { droppedLegacySparse: false, ensuredPartial: false };
  }
  const collection = db.collection(COLLECTION_NAME);
  let existingIndexes: Array<{
    name?: string;
    key?: Record<string, unknown>;
    sparse?: boolean;
    partialFilterExpression?: Record<string, unknown>;
  }> = [];

  try {
    existingIndexes = await collection.indexes();
  } catch (err) {
    const code = (err as { code?: number } | null)?.code;
    // Code 26 = NamespaceNotFound (fresh database before ceocompanies exists).
    if (code !== 26) {
      logger.warn(`[CeoCompanyMigration] Could not inspect indexes on ${COLLECTION_NAME}`);
      return { droppedLegacySparse: false, ensuredPartial: false };
    }
  }

  let droppedLegacySparse = false;
  let alreadyHasPartial = false;

  for (const idx of existingIndexes) {
    const matchesKey =
      idx.name === INDEX_NAME ||
      (idx.key && idx.key.user === 1 && idx.key.idempotencyKey === 1 && Object.keys(idx.key).length === 2);
    if (!matchesKey || !idx.name) {
      continue;
    }
    const partialField = idx.partialFilterExpression?.idempotencyKey as
      | { $type?: unknown }
      | undefined;
    const isDesiredPartial = !idx.sparse && partialField?.$type === 'string';
    if (isDesiredPartial && idx.name === INDEX_NAME) {
      alreadyHasPartial = true;
      continue;
    }
    await collection.dropIndex(idx.name);
    droppedLegacySparse = true;
    logger.info(`[CeoCompanyMigration] Dropped legacy index ${COLLECTION_NAME}.${idx.name}`);
  }

  if (!alreadyHasPartial) {
    await collection.createIndex(
      { user: 1, idempotencyKey: 1 },
      {
        name: INDEX_NAME,
        unique: true,
        partialFilterExpression: PARTIAL_FILTER,
      },
    );
  }

  return { droppedLegacySparse, ensuredPartial: true };
}
