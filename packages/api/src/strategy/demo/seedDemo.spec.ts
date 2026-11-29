import mongoose from 'mongoose';
import { createStrategyMethods } from '@librechat/data-schemas';
import {
  strategyDataSchemas,
  strategyProposalSchema,
  strategyBusinessWeek,
} from 'librechat-data-provider';
import type { StrategyMethods } from '@librechat/data-schemas';
import { seedDemo, demoTimeline } from './seedDemo';
import { notes, PHU_AN_DESCRIPTION } from './phuAn';

it.each(['extended', 'exact', 'incomplete', 'if-missing'])(
  'preserves an existing %s seed without writes and fails only for missing counts',
  async (kind) => {
    const db = createStrategyMethods(mongoose);
    const now = new Date('2026-10-27T03:00:00Z');
    const company = strategyDataSchemas.company.parse({
      name: 'Demo',
      industry: null,
      region: null,
      ownerDescription: PHU_AN_DESCRIPTION,
      ownerSaidAt: now.toISOString(),
      ownerProvenance: {
        kind: 'owner',
        quote: PHU_AN_DESCRIPTION.normalize('NFD'),
        saidAt: now.toISOString(),
      },
      websiteText: '',
      websiteFetch: 'not_requested',
      profileSummary: null,
      activeAt: now.toISOString(),
    });
    jest.spyOn(db, 'listStrategyCompanies').mockResolvedValue([
      {
        ...company,
        id: 'b'.repeat(24),
        companyId: 'b'.repeat(24),
        ownerId: 'a'.repeat(24),
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      },
    ]);
    const expected: Record<string, number> = {
      source: 17,
      notebook: notes.length,
      claim: 5,
      market: 1,
      goals: 1,
      page: 1,
      options: 1,
      rule: 8,
      head: 4,
      round: 2,
      answer: 4,
      summary: 1,
      today: 1,
    };
    jest
      .spyOn(db, 'countStrategyRecords')
      .mockImplementation(async (_scope, entity) =>
        entity === 'notebook' && ['incomplete', 'if-missing'].includes(kind)
          ? notes.length - 1
          : (expected[entity] ?? 0) + (kind === 'extended' ? 1 : 0),
      );
    jest.spyOn(db, 'getStrategyRecord').mockResolvedValue(null);
    const create = jest.spyOn(db, 'createStrategyCompany');
    const save = jest.spyOn(db, 'saveStrategyRecord');
    const select = jest.spyOn(db, 'setStrategySelection');
    const resetCompany = jest.fn();
    const result = seedDemo(
      db,
      { ownerId: 'a'.repeat(24) },
      { now, resetCompany, ifMissing: kind === 'if-missing' },
    );
    if (kind === 'incomplete') await expect(result).rejects.toThrow('DEMO_INCOMPLETE_USE_RESET');
    else await expect(result).resolves.toMatchObject({ seeded: false, companyId: 'b'.repeat(24) });
    for (const write of [create, save, select, resetCompany]) expect(write).not.toHaveBeenCalled();
  },
);

it('uses Vietnam business time across UTC midnight, weeks and year boundaries', () => {
  const timeline = demoTimeline(new Date('2026-12-31T18:00:00Z'));
  expect(timeline.today).toBe('2027-01-01');
  expect(timeline.currentWeek).toBe('2026-12-28');
  expect(timeline.days.slice(1)).toEqual([
    '2026-12-11',
    '2026-12-13',
    '2026-12-13',
    '2026-12-20',
    '2027-01-01',
  ]);
  expect(timeline.session(1)).toBe('2026-12-11T02:00:00.000Z');
});

it('keeps sessions two and three in the first session week for every seed weekday', () => {
  for (let weekday = 0; weekday < 7; weekday++) {
    const now = new Date(Date.parse('2026-10-26T03:00:00Z') + weekday * 86400000);
    const timeline = demoTimeline(now);
    const firstWeek = strategyBusinessWeek(new Date(timeline.session(1)));
    expect(strategyBusinessWeek(new Date(timeline.session(2)))).toBe(firstWeek);
    expect(strategyBusinessWeek(new Date(timeline.session(3)))).toBe(firstWeek);
    expect(Date.parse(timeline.session(4)) - Date.parse(timeline.session(3))).toBe(7 * 86400000);
    expect(Date.parse(timeline.session(5)) - Date.parse(timeline.session(1))).toBe(21 * 86400000);
    expect(timeline.session(2) >= timeline.session(1)).toBe(true);
    expect(timeline.session(3) >= timeline.session(2)).toBe(true);
  }
});

it('generates schema-valid payloads without Mongo; database invariants have a separate integration suite', async () => {
  const db = createStrategyMethods(mongoose);
  const now = new Date('2026-10-27T03:00:00Z');
  const written: string[] = [];
  let nextId = 0;
  const base = () => ({
    id: (++nextId).toString(16).padStart(24, '0'),
    ownerId: 'a'.repeat(24),
    companyId: 'b'.repeat(24),
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  });
  jest.spyOn(db, 'listStrategyCompanies').mockResolvedValue([]);
  jest.spyOn(db, 'createStrategyCompany').mockImplementation(async (_identity, data) => ({
    ok: true,
    value: { ...strategyDataSchemas.company.parse(data), ...base() },
  }));
  const save: StrategyMethods['saveStrategyRecord'] = async (_scope, kind, data) => {
    strategyDataSchemas[kind].parse(data);
    written.push(kind);
    return { ok: true, value: { ...data, ...base() } };
  };
  jest.spyOn(db, 'saveStrategyRecord').mockImplementation(save);
  jest.spyOn(db, 'proposeStrategyPage').mockImplementation(async (_scope, proposal) => {
    strategyProposalSchema.parse(proposal);
    return {
      ok: true,
      value: { ...base(), bottleneck: {}, direction: {}, notDoing: {}, goals: {} },
    };
  });
  jest.spyOn(db, 'transitionStrategyRecord').mockResolvedValue({ ok: true, value: true });
  jest.spyOn(db, 'setStrategySelection').mockResolvedValue(true);
  jest.spyOn(db, 'countStrategyRecords').mockResolvedValue(0);
  jest.spyOn(db, 'getStrategyRecord').mockResolvedValue(null);
  await seedDemo(db, { ownerId: 'a'.repeat(24) }, { now, resetCompany: jest.fn() });
  expect(written.filter((kind) => kind === 'notebook')).toHaveLength(notes.length);
  expect(written.filter((kind) => kind === 'answer')).toHaveLength(4);
  expect(written.filter((kind) => kind === 'today')).toHaveLength(1);
});
