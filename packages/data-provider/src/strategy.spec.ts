import {
  strategyDataSchemas,
  strategyNarrativeSchema,
  strategyOwnerSchemas,
  strategyOwnerText,
  strategyQuantitySchema,
  strategyDaySchema,
  strategyBusinessDay,
  strategyBusinessWeek,
} from './strategy';

const id = 'a'.repeat(24);
const instant = '2026-10-27T03:00:00.000Z';
const quantity = {
  value: 12,
  unit: 'khách',
  provenance: { kind: 'estimate', method: 'Dựa vào mẫu khảo sát' },
};

describe('Strategy contracts', () => {
  it('rejects a 3 MB pathological owner value before NFC in under 50 ms', () => {
    const body = { text: '\u0301\u0316'.repeat(786420), saidAt: instant };
    const start = performance.now();
    const parsed = strategyOwnerSchemas.claimCreate.safeParse(body);
    const elapsed = performance.now() - start;
    expect(parsed.success).toBe(false);
    expect(elapsed).toBeLessThan(50);
    expect(() => strategyOwnerText(body.text, new Date(instant))).toThrow();
  });

  it('bounds combining runs before NFC and keeps Vietnamese NFC and final length limits', () => {
    const parsed = strategyOwnerText(`a${'\u0301\u0316'.repeat(3000)}`, new Date(instant));
    expect(parsed.text.length).toBeLessThanOrEqual(5);
    expect(parsed.provenance.quote).toBe(parsed.text);
    expect(strategyOwnerText('a\u0306\u0301', new Date(instant)).text).toBe('ắ');
    expect(strategyOwnerSchemas.companyPatch.safeParse({ name: 'x'.repeat(161) }).success).toBe(
      false,
    );
  });
  it.each(['2026-10-25T17:00:00.000Z', '2026-11-08T17:00:00.001Z'])(
    'bounds round deadlines relative to the business week: %s',
    (closesAt) => {
      const result = strategyDataSchemas.round.safeParse({
        weekOf: '2026-10-26',
        closesAt,
        status: 'draft',
        questions: [],
      });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues).toContainEqual(
          expect.objectContaining({
            path: ['closesAt'],
            code: 'custom',
            message: 'INVALID_CLOSE_DATE',
          }),
        );
      }
    },
  );
  it('uses the Vietnam business day and Monday across UTC boundaries', () => {
    expect(strategyBusinessDay(new Date('2026-10-26T17:30:00Z'))).toBe('2026-10-27');
    expect(strategyBusinessWeek(new Date('2026-10-26T17:30:00Z'))).toBe('2026-10-26');
    expect(strategyBusinessWeek(new Date('2026-10-25T17:30:00Z'))).toBe('2026-10-26');
  });

  it('allows digits in units, segments and metrics and rejects them in action labels', () => {
    const prose = { text: 'Khách quen', numbers: [] };
    expect(strategyQuantitySchema.parse({ ...quantity, unit: 'm2' }).unit).toBe('m2');
    expect(
      strategyDataSchemas.market.parse({
        tiers: { total: null, reachable: null, winnable_this_year: null },
        targetCustomers: [{ id, name: 'Khách', segment: 'B2B', why: prose, status: 'target' }],
        lossLog: [],
      }).targetCustomers[0].segment,
    ).toBe('B2B');
    expect(
      strategyDataSchemas.goals.parse({
        goals: [
          {
            id,
            title: prose,
            metric: 'Doanh thu Q4',
            target: quantity,
            deadline: '2026-12-31',
            ownerName: 'Lan',
            status: 'unknown',
          },
        ],
      }).goals[0].metric,
    ).toBe('Doanh thu Q4');
    const result = strategyDataSchemas.today.safeParse({
      date: '2026-10-27',
      items: [
        {
          id,
          title: prose,
          recommendation: { who: 'Lan', deadline: '2026-10-28', cost: null, note: prose },
          actionLabel: 'Xem 2',
          ref: { kind: 'goal', id },
          status: 'open',
        },
      ],
      keyNumbers: [],
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues).toContainEqual(
        expect.objectContaining({
          path: ['items', 0, 'actionLabel'],
          code: 'custom',
          message: 'NUMERIC_LABEL',
        }),
      );
    }
  });
  it.each([
    { kind: 'web', sourceId: id },
    { kind: 'estimate', method: 'Khảo sát' },
    { kind: 'owner', saidAt: instant, quote: 'Có 12 khách' },
    { kind: 'company_data', headId: id, speakerName: 'Lan', saidAt: instant },
  ])('accepts attributed quantities: $kind', (provenance) => {
    expect(strategyQuantitySchema.safeParse({ ...quantity, provenance }).success).toBe(true);
  });

  it.each([
    undefined,
    {},
    { kind: 'web' },
    { kind: 'estimate' },
    { kind: 'owner', quote: '12' },
    { kind: 'company_data', speakerName: 'Lan', saidAt: instant },
  ])('rejects incomplete provenance %j', (provenance) => {
    expect(strategyQuantitySchema.safeParse({ ...quantity, provenance }).success).toBe(false);
  });

  it.each([
    { text: 'Có 12 khách', numbers: [] },
    { text: 'Có ١٢ khách', numbers: [] },
    { text: 'Có {1} khách', numbers: [quantity] },
    { text: 'Có {00} khách', numbers: [quantity] },
    { text: 'Khách', numbers: [quantity] },
    { text: 'Có {0} khách', numbers: [{ value: 12, unit: 'khách' }] },
  ])('rejects unattributed or unresolved narrative %j', (input) => {
    expect(strategyNarrativeSchema.safeParse(input).success).toBe(false);
  });

  it('normalizes Vietnamese, permits repeated placeholders and identifies the offending substring', () => {
    const parsed = strategyNarrativeSchema.parse({
      text: 'Có {0} khách, {0} khách',
      numbers: [quantity],
    });
    expect(parsed.text).toBe('Có {0} khách, {0} khách');
    const result = strategyNarrativeSchema.safeParse({ text: 'Có 12 khách', numbers: [] });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]).toMatchObject({ path: ['text'], params: { substring: '12' } });
    }
  });

  it('stamps owner text and rejects caller-provided attribution and immutable fields', () => {
    expect(strategyOwnerText('Có 12 khách', new Date(instant))).toEqual({
      text: 'Có 12 khách',
      provenance: { kind: 'owner', saidAt: instant, quote: 'Có 12 khách' },
    });
    expect(
      strategyOwnerSchemas.notebookPatch.safeParse({
        text: 'Có 12 khách',
        provenance: { kind: 'web', sourceId: id },
      }).success,
    ).toBe(false);
    expect(strategyOwnerSchemas.companyPatch.safeParse({ ownerId: id }).success).toBe(false);
    expect(
      strategyOwnerSchemas.ruleCreate.safeParse({
        ifText: { text: '{0}', numbers: [quantity] },
        thenText: 'Gọi chủ',
        earlySignal: 'Khách ít',
        watcherName: 'Lan',
      }).success,
    ).toBe(false);
  });

  it.each(['today', 'this week', '2026-02-29', '2026-13-01', '2026-1-01'])(
    'rejects relative or impossible day %s',
    (value) => {
      expect(strategyDaySchema.safeParse(value).success).toBe(false);
    },
  );

  it('bounds business values, arrays, strings, dates and distinct labels', () => {
    expect(strategyQuantitySchema.safeParse({ ...quantity, value: Infinity }).success).toBe(false);
    expect(strategyQuantitySchema.safeParse({ ...quantity, value: 1e16 }).success).toBe(false);
    expect(
      strategyOwnerSchemas.claimCreate.safeParse({ text: 'a'.repeat(4001), saidAt: instant })
        .success,
    ).toBe(false);
    expect(strategyDataSchemas.goals.safeParse({ goals: Array(4).fill({}) }).success).toBe(false);
    expect(
      strategyDataSchemas.today.safeParse({
        date: '2026-10-27',
        items: [],
        keyNumbers: Array(4).fill({ label: 'Khách', quantity }),
      }).success,
    ).toBe(false);
    expect(
      strategyOwnerSchemas.roundCreate.safeParse({ weekOf: '2026-10-27', questions: [] }).success,
    ).toBe(false);
    const prose = { text: 'Thử hướng mới', numbers: [] };
    const option = { label: 'A', summary: prose, cost: prose, gain: prose, risk: prose };
    expect(
      strategyDataSchemas.options.safeParse({
        question: prose,
        options: [option, option],
        recommended: 'A',
        status: 'proposed',
      }).success,
    ).toBe(false);
  });

  it('rejects duplicate round head ids and question ids before transport', () => {
    const duplicateHead = strategyOwnerSchemas.roundCreate.safeParse({
      weekOf: '2026-10-27',
      questions: [
        { headId: id, items: [{ id: `${id.slice(0, 23)}1`, text: 'Câu hỏi 1' }] },
        { headId: id, items: [{ id: `${id.slice(0, 23)}2`, text: 'Câu hỏi 2' }] },
      ],
    });
    expect(duplicateHead.success).toBe(false);
    const duplicateQuestion = strategyOwnerSchemas.roundCreate.safeParse({
      weekOf: '2026-10-27',
      questions: [
        { headId: id, items: [{ id: `${id.slice(0, 23)}1`, text: 'Câu hỏi 1' }] },
        {
          headId: `${id.slice(0, 23)}2`,
          items: [{ id: `${id.slice(0, 23)}1`, text: 'Câu hỏi 2' }],
        },
      ],
    });
    expect(duplicateQuestion.success).toBe(false);
  });
});
