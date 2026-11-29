import mongoose from 'mongoose';
import { createStrategyModels } from '~/models/strategy';

const models = createStrategyModels(mongoose);
const scope = { ownerId: 'a'.repeat(24), companyId: 'b'.repeat(24) };

describe('Strategy storage schemas', () => {
  it('uses company-first domain indexes and unique singleton/weekly constraints', () => {
    for (const [name, model] of Object.entries(models)) {
      if (name === 'StrategyOwnerState') {
        continue;
      }
      for (const [index] of model.schema.indexes()) {
        if (name === 'StrategyCompany' && Object.keys(index)[0] === 'ownerId') {
          continue;
        }
        if (name === 'StrategyBinding' && 'tenantId' in index) {
          continue;
        }
        expect(Object.keys(index)[0]).toBe('companyId');
      }
    }
    expect(models.StrategyCompany.schema.indexes()).toContainEqual([
      { ownerId: 1, tenantId: 1, updatedAt: -1, _id: -1 },
      expect.any(Object),
    ]);
    expect(models.StrategyNotebook.schema.indexes()).toContainEqual([
      { companyId: 1, status: 1, date: -1, _id: -1 },
      expect.any(Object),
    ]);
    expect(models.StrategyRound.schema.indexes()).toEqual(
      expect.arrayContaining([
        [{ companyId: 1, weekOf: 1 }, expect.objectContaining({ unique: true })],
        [
          { companyId: 1, status: 1 },
          expect.objectContaining({ unique: true, partialFilterExpression: { status: 'open' } }),
        ],
      ]),
    );
  });

  it('rejects oversized arrays and business values without using Mixed storage', () => {
    const board = new models.StrategyToday({
      ...scope,
      date: '2026-10-27',
      items: Array(4).fill({}),
      keyNumbers: [],
    });
    expect(board.validateSync()?.errors.items).toBeDefined();
    const goal = new models.StrategyGoals({
      ...scope,
      goals: [
        {
          id: 'c'.repeat(24),
          target: {
            value: 1e16,
            unit: 'khách',
            provenance: { kind: 'estimate', method: 'Khảo sát' },
          },
        },
      ],
    });
    expect(goal.validateSync()).toBeDefined();
    for (const model of Object.values(models)) {
      model.schema.eachPath((_name, path) => {
        expect(path.instance).not.toBe('Mixed');
      });
    }
  });

  it('persists absolute instants as Date and keeps proposed and decided content separately', () => {
    const page = new models.StrategyPage({
      ...scope,
      bottleneck: {
        decided: {
          content: { text: 'Hướng hiện tại', numbers: [] },
          decidedAt: '2026-10-26T03:00:00.000Z',
          decidedBy: scope.ownerId,
        },
        proposal: {
          content: { text: 'Hướng mới', numbers: [] },
          proposedAt: '2026-10-27T03:00:00.000Z',
        },
      },
      direction: {},
      notDoing: {},
      goals: {},
    });
    expect(page.validateSync()).toBeUndefined();
    expect(page.get('bottleneck.proposal.proposedAt')).toBeInstanceOf(Date);
    expect(page.get('bottleneck.decided.content.text')).toBe('Hướng hiện tại');
    expect(page.get('bottleneck.proposal.content.text')).toBe('Hướng mới');
  });

  it('rejects unknown persistence fields and excludes link credentials from default queries', () => {
    expect(() => new models.StrategyHead({ ...scope, arbitrary: true })).toThrow();
    for (const field of ['tokenHash', 'tokenCreatedAt', 'tokenExpiresAt', 'revokedAt']) {
      expect(models.StrategyHead.schema.path(field).options.select).toBe(false);
    }
  });
});
