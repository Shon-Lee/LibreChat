import { ceoFlowsPatchSchema } from 'librechat-data-provider';
import { ceoTestCompany, ceoTestPlanDoc } from '../fixtures.helper';
import { applyFlowsPatch, CEO_HABIT_WEEKS } from '../flows';

const NOW = '2026-12-08T03:00:00.000Z';
const plan = () => ceoTestPlanDoc(ceoTestCompany(), 'locked').content;

describe('applyFlowsPatch', () => {
  it('rejects an empty patch at the schema', () => {
    expect(ceoFlowsPatchSchema.safeParse({}).success).toBe(false);
    expect(ceoFlowsPatchSchema.safeParse({ approvePatchId: 'p1w' }).success).toBe(true);
  });

  it('approving a this-week fix returns a weekly task and marks the first habit week', () => {
    const result = applyFlowsPatch(plan(), { approvePatchId: 'p1w' }, NOW);
    if (!result.ok) {
      throw new Error('expected ok');
    }
    const patch = result.value.content.flows?.[0].patches.find((p) => p.id === 'p1w');
    expect(patch).toMatchObject({ status: 'approved', habitWeeksCompleted: 1 });
    expect(result.value.weeklyItem?.title).toBeTruthy();
    expect(result.value.weeklyItem?.status).toBe('accepted');
  });

  it('approving a this-year fix adds no weekly task', () => {
    const result = applyFlowsPatch(plan(), { approvePatchId: 'p1y' }, NOW);
    expect(result.ok && result.value.weeklyItem).toBeFalsy();
  });

  it('advances the habit to in_habit after four weeks and never past it', () => {
    let content = plan();
    for (let week = 0; week < CEO_HABIT_WEEKS + 2; week++) {
      const next = applyFlowsPatch(content, { advanceHabitPatchId: 'p1w' }, NOW);
      if (!next.ok) {
        throw new Error('expected ok');
      }
      content = next.value.content;
    }
    const patch = content.flows?.[0].patches.find((p) => p.id === 'p1w');
    expect(patch).toMatchObject({ status: 'in_habit', habitWeeksCompleted: CEO_HABIT_WEEKS });
  });

  it('toggles a duty conflict and an incentive hazard back and forth', () => {
    const first = applyFlowsPatch(
      plan(),
      { toggleDutyConflictId: 'd1', toggleIncentiveHazardId: 'h1' },
      NOW,
    );
    if (!first.ok) {
      throw new Error('expected ok');
    }
    expect(first.value.content.dutyConflicts?.find((d) => d.id === 'd1')?.resolved).toBe(true);
    expect(first.value.content.incentiveHazards?.find((h) => h.id === 'h1')?.applied).toBe(true);
    const back = applyFlowsPatch(first.value.content, { toggleDutyConflictId: 'd1' }, NOW);
    expect(back.ok && back.value.content.dutyConflicts?.find((d) => d.id === 'd1')?.resolved).toBe(
      false,
    );
  });

  it('records incidents with growing ids', () => {
    const content = plan();
    const slug = content.flows?.[0].slug ?? '';
    const once = applyFlowsPatch(
      content,
      { addIncident: { flowSlug: slug, stepOrder: 2, note: 'Suýt mất đơn', amountVnd: 5_000_000 } },
      NOW,
    );
    if (!once.ok) {
      throw new Error('expected ok');
    }
    const twice = applyFlowsPatch(
      once.value.content,
      { addIncident: { flowSlug: slug, stepOrder: 3, note: 'Sai giá' } },
      NOW,
    );
    const incidents = twice.ok ? (twice.value.content.flows?.[0].incidents ?? []) : [];
    expect(incidents.map((i) => i.id)).toEqual(['inc1', 'inc2']);
    expect(incidents[0]).toMatchObject({ date: NOW, amountVnd: 5_000_000, resolved: false });
  });

  it('upserts a flow by slug without duplicating it', () => {
    const content = plan();
    const flow = {
      ...(content.flows?.[0] as NonNullable<typeof content.flows>[number]),
      title: 'Đổi tên',
    };
    const result = applyFlowsPatch(content, { upsertFlow: flow }, NOW);
    expect(result.ok && result.value.content.flows).toHaveLength(content.flows?.length ?? 0);
    expect(result.ok && result.value.content.flows?.[0].title).toBe('Đổi tên');
  });

  it('answers unknown ids with stable codes', () => {
    expect(applyFlowsPatch(plan(), { approvePatchId: 'nope' }, NOW)).toEqual({
      ok: false,
      error: { code: 'CEO_FLOW_PATCH_NOT_FOUND' },
    });
    expect(applyFlowsPatch(plan(), { toggleDutyConflictId: 'nope' }, NOW)).toMatchObject({
      ok: false,
      error: { code: 'CEO_FLOW_PATCH_NOT_FOUND' },
    });
    expect(
      applyFlowsPatch(plan(), { addIncident: { flowSlug: 'nope', stepOrder: 1, note: 'x' } }, NOW),
    ).toEqual({ ok: false, error: { code: 'CEO_FLOW_NOT_FOUND' } });
  });
});
