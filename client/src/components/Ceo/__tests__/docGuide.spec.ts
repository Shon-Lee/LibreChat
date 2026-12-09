import { aop } from 'librechat-data-provider';
import type { DocContext } from '../intake/docGuide';
import { adviseDoc, cleanAdvisorText, docPurpose, isFlowTurn } from '../intake/docGuide';

const BANNED = /\b(ADR|RTO|RPO|SHA-256|ABB|SBB|KRI|VaR)\b|NaN|undefined|Infinity|—/;

function presetContext(id: (typeof aop.PRESET_IDS)[number]): DocContext {
  const company = aop.buildPreset(id);
  return {
    company,
    result: aop.evaluateCompany(company),
    adapter: aop.getAdapter(company.archetype),
    scenarioId: 'base',
    impacts: aop.riskImpacts(company),
    facts: aop.makeEmptyFacts('x', 'y'),
  };
}

describe('document advisor', () => {
  it.each(aop.PRESET_IDS)(
    'names the real threshold count and the trade revenue drivers for %s',
    (pid) => {
      const ctx = presetContext(pid);
      const texts = aop.ARTIFACT_IDS.flatMap((id) => {
        const advice = adviseDoc(id, ctx);
        return [...advice.actions.map((a) => a.label), advice.next?.reason ?? ''];
      });
      const all = texts.join(' | ');
      const counts = [...all.matchAll(/(\d+) ngưỡng/g)].map((m) => Number(m[1]));
      expect(counts.length).toBeGreaterThan(0);
      expect(new Set(counts)).toEqual(new Set([ctx.company.thresholds.length]));
      expect(all).toContain(`${ctx.company.thresholds.length} ngưỡng an toàn`);

      const purpose = docPurpose('sheet-2', ctx.adapter);
      if (ctx.company.archetype === 'service_education') {
        expect(purpose).toContain('số học viên');
        expect(purpose).toContain('học phí thu trước');
      } else {
        expect(purpose).not.toContain('học phí');
      }
      expect(purpose).not.toContain('do số lượng');
      const bridge = adviseDoc('sheet-2', ctx).notes.join(' ');
      if (ctx.company.archetype === 'service_education') {
        expect(bridge).not.toMatch(/do sản lượng|do mặt hàng/);
      }
    },
  );

  it('speaks of the thresholds without a number when the company has none', () => {
    const ctx = presetContext('phu-an');
    const bare = { ...ctx, company: { ...ctx.company, thresholds: [] } };
    const labels = adviseDoc('data-chat', bare).actions.map((a) => a.label);
    expect(labels).toContain('Xem các ngưỡng an toàn hôm nay');
  });

  it.each(aop.PRESET_IDS)(
    'gives every document a purpose, 1-3 notes and 2-3 options for %s',
    (pid) => {
      const ctx = presetContext(pid);
      for (const id of aop.ARTIFACT_IDS) {
        const purpose = docPurpose(id, ctx.adapter);
        const advice = adviseDoc(id, ctx);
        expect(purpose.length).toBeGreaterThan(20);
        expect(advice.notes.length).toBeGreaterThanOrEqual(1);
        expect(advice.notes.length).toBeLessThanOrEqual(3);
        expect(advice.actions.length).toBeGreaterThanOrEqual(2);
        expect(advice.actions.length).toBeLessThanOrEqual(3);
        expect(advice.actions.some((a) => a.kind === 'open' && a.artifactId === id)).toBe(false);
        for (const text of [purpose, ...advice.notes, ...advice.actions.map((a) => a.label)]) {
          expect(text).not.toMatch(BANNED);
        }
        if (advice.next) {
          expect(advice.next.id).not.toBe(id);
        }
      }
    },
  );

  it('keeps assumption changes inside the allowed range', () => {
    for (const pid of aop.PRESET_IDS) {
      const ctx = presetContext(pid);
      for (const id of aop.ARTIFACT_IDS) {
        for (const action of adviseDoc(id, ctx).actions) {
          if (action.kind !== 'assume') {
            continue;
          }
          const a = ctx.company.assumptions.find((x) => x.id === action.nodeId);
          expect(a).toBeDefined();
          expect(action.value).not.toBe(a?.value);
          if (a?.min != null) {
            expect(action.value).toBeGreaterThanOrEqual(a.min);
          }
          if (a?.max != null) {
            expect(action.value).toBeLessThanOrEqual(a.max);
          }
        }
      }
    }
  });

  it('hides the build steps from the free conversation but keeps goal-seek answers', () => {
    const turns: aop.StudioChatTurn[] = [
      { role: 'advisor', artifactId: 'today', text: 'Đang dựng "Hôm nay". Câu hỏi?' },
      { role: 'user', artifactId: 'today', text: 'Thận trọng 2,5 tháng' },
      {
        role: 'advisor',
        artifactId: 'today',
        text: 'Tôi đã mở "Hôm nay" ngay bên phải (doanh thu 1 tỷ). Bấm "Xác nhận và lưu vào danh sách".',
      },
      { role: 'user', artifactId: 'today', text: 'thu tiền trong bao nhiêu ngày?' },
      {
        role: 'advisor',
        artifactId: 'today',
        text: 'Khách trả trong 41 ngày vẫn giữ được ngưỡng.',
      },
    ];
    expect(turns.map((_, i) => isFlowTurn(turns, i))).toEqual([true, true, true, false, false]);
    expect(
      cleanAdvisorText(
        'Tôi đã mở "Hôm nay" bên phải và tính trực tiếp câu hỏi của anh/chị: khách trả trong 41 ngày.',
      ),
    ).toBe('Khách trả trong 41 ngày.');
  });
});
