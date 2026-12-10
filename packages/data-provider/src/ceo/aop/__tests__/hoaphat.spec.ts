import type { Dossier } from '../dossier';
import { evaluatePosture, applyPosture, postureMapping, SUGGEST_TAG } from '../posture';
import { hoaPhatDossier } from '../__fixtures__/hoaphat';
import { companyFromDossier } from '../dossierbridge';
import { checkCaps, checkOption } from '../caps';
import { reviewTriggers } from '../trigger';
import { evaluateCompany } from '../graph';
import { ESTIMATE_TAG } from '../generic';
import { listInputs } from '../inputs';
import { fmtMoney } from '../format';

const TY = 1e9;
const build = (d: Dossier = hoaPhatDossier) => companyFromDossier(d);

describe('Hòa Phát: tập đoàn niêm yết 2024', () => {
  const { company, report } = build();
  const base = evaluateCompany(company, { scenarioId: 'base' });

  it('số công bố thắng số ước: doanh thu 138.855 tỷ, 32.780 người, không ước theo ngành', () => {
    const revenue = company.facts?.find((f) => f.key === 'revenue');
    const staff = company.facts?.find((f) => f.key === 'staff');
    expect(revenue?.value).toBe(138855 * TY);
    expect(revenue?.prov.status).toBe('sourced');
    expect(revenue?.prov.source?.title).toBe('Báo cáo thường niên 2024');
    expect(staff?.value).toBe(32780);
    expect(staff?.prov.status).toBe('sourced');
    expect(base.get('staff.headcount')).toBe(32780);
    expect(company.scale?.kind).toBe('listed');
    // Không giả định nào mang nhãn ước theo ngành khi số công bố đã có.
    for (const a of company.assumptions) {
      if (['opening_cash', 'interest_rate', 'debt_balance'].includes(a.id)) {
        expect(a.label.endsWith(ESTIMATE_TAG)).toBe(false);
      }
    }
    const baseRevenue = company.items.reduce((s, it) => s + it.base.volume * it.base.netPrice, 0);
    expect(Math.abs(baseRevenue - 138855 * TY) / (138855 * TY)).toBeLessThan(1e-4);
    // Số riêng công ty mẹ (50.000 tỷ) không thay số hợp nhất.
    expect(company.history?.find((y) => y.year === 2024)?.revenue).toBe(138855 * TY);
    expect(company.history?.find((y) => y.year === 2024)?.consolidated).toBe(true);
  });

  it('mảng kinh doanh thành dòng ở Bảng 1, mảng chưa công bố doanh thu không có số', () => {
    expect(company.items.map((i) => i.name)).toEqual(['Thép', 'Nông nghiệp', 'Bất động sản', 'Các mảng còn lại']);
    expect(company.items.some((i) => i.name === 'Điện máy gia dụng')).toBe(false);
    const steel = company.facts?.find((f) => f.key === 'segment.1');
    expect(steel?.value).toBe(107710 * TY);
    expect(steel?.prov.status).toBe('sourced');
    const rest = company.facts?.find((f) => f.key === 'segment.other');
    expect(rest?.prov.status).toBe('inferred');
    expect(rest?.prov.basis).toContain('trừ các mảng đã công bố');
  });

  it('số đọc được trên mọi bảng, không "0,0", NaN hay Infinity', () => {
    expect(fmtMoney(138855 * TY)).toBe('138.855 tỷ');
    expect(fmtMoney(138855 * TY, { compact: true })).toBe('138,9 nghìn tỷ');
    const strings: string[] = [];
    for (const it of company.items) {
      strings.push(fmtMoney(it.base.volume * it.base.netPrice), fmtMoney(it.base.netPrice), fmtMoney(it.base.unitCost));
    }
    for (const k of ['pl.revenue', 'pl.ebit', 'pl.net', 'pl.interest', 'cash.minBalance', 'cash.end', 'cash.netAnnual']) {
      strings.push(fmtMoney(base.get(k)));
    }
    for (const b of company.budget) {
      strings.push(fmtMoney(b.amount));
    }
    for (const row of listInputs(company)) {
      if (row.unit === 'dong' && row.value !== null) {
        strings.push(fmtMoney(row.value));
      }
    }
    for (const s of strings) {
      expect(s).not.toMatch(/NaN|Infinity|undefined/);
      expect(s).not.toMatch(/^0,0 /);
      expect(s.length).toBeLessThan(22);
    }
  });

  it('biên lãi gộp và chi phí cố định tính từ số báo cáo và nói rõ cách tính', () => {
    const gm = company.facts?.find((f) => f.key === 'gross_margin');
    expect(gm?.value).toBeCloseTo(15500 / 138855, 3);
    expect(gm?.prov.status).toBe('inferred');
    expect(gm?.prov.basis).toContain('lãi gộp chia doanh thu năm 2024');
    const fixed = company.facts?.find((f) => f.key === 'fixed_cost');
    expect(fixed?.value).toBe((15500 - 14100) * TY);
    expect(fixed?.prov.basis).toContain('lãi gộp trừ lãi trước lãi vay và thuế năm 2024');
  });

  it('lãi vay thực của công ty từ báo cáo; lãi suất thị trường là khoảng giữ nguyên', () => {
    const interest = company.assumptions.find((a) => a.id === 'interest_rate');
    expect(interest?.value).toBeCloseTo(2400 / 62000, 3);
    expect(interest?.prov?.cite).toBe('C6');
    expect(interest?.range).toEqual({ low: 0.065, high: 0.08 });
    expect(evaluateCompany(company, { scenarioId: 'conservative' }).get('interest_rate')).toBeCloseTo(0.08, 6);
    expect(evaluateCompany(company, { scenarioId: 'stretch' }).get('interest_rate')).toBeCloseTo(0.065, 6);
  });

  it('khoảng tăng trưởng ngành (B3) là biên của hai kịch bản, kịch bản chuẩn lấy điểm giữa', () => {
    expect(evaluateCompany(company, { scenarioId: 'conservative' }).get('existing_growth_delta')).toBeCloseTo(0.02, 6);
    expect(base.get('existing_growth_delta')).toBeCloseTo(0.055, 6);
    expect(evaluateCompany(company, { scenarioId: 'stretch' }).get('existing_growth_delta')).toBeCloseTo(0.09, 6);
  });

  it('mọi giả định có dòng tác động đều mang nguồn và mã yếu tố của hồ sơ', () => {
    const cites: Record<string, string> = {
      price_delta: 'B6',
      existing_growth_delta: 'B3',
      input_cost_delta: 'B5',
      payroll_delta: 'A11',
      energy_cost_delta: 'A6',
      fx_delta: 'A4',
    };
    for (const [id, cite] of Object.entries(cites)) {
      const a = company.assumptions.find((x) => x.id === id);
      expect(a?.prov?.status).toBe('sourced');
      expect(a?.prov?.cite).toBe(cite);
      expect(a?.prov?.source?.url).toMatch(/^https:/);
      expect(a?.affects).toBeTruthy();
    }
    for (const row of listInputs(company)) {
      expect(['sourced', 'inferred', 'owner', 'missing']).toContain(row.prov.status);
      if (row.prov.status === 'inferred') {
        expect(row.prov.basis).toBeTruthy();
      }
    }
  });

  it('tỷ giá và năng lượng chưa có tỷ trọng thì chưa chạm giá vốn và hỏi chủ', () => {
    expect(company.assumptions.find((a) => a.id === 'fx_import_share')?.prov?.status).toBe('missing');
    expect(company.questions?.some((q) => q.id === 'q-fx_import_share')).toBe(true);
    const shocked = evaluateCompany(company, { overrides: { fx_delta: 0.3 } });
    expect(shocked.get('pl.ebit')).toBe(base.get('pl.ebit'));
  });

  it('kế hoạch công bố đặt cạnh kế hoạch của bộ máy', () => {
    expect(company.published?.year).toBe(2025);
    expect(company.published?.revenue).toBe(160000 * TY);
    expect(company.published?.prov.status).toBe('sourced');
  });

  it('khẩu vị D: mọi mức là gợi ý, có cơ sở, nối vào ngưỡng hiện có', () => {
    const items = company.posture?.items ?? [];
    expect(items.map((i) => i.id).sort()).toEqual(['D2', 'D3', 'D4', 'D5']);
    for (const i of items) {
      expect(i.suggested).toBe(true);
      expect(i.prov.status).toBe('inferred');
      expect(i.prov.basis).toMatch(/^gợi ý:/);
    }
    expect(company.thresholds.find((t) => t.id === 't1')?.label).toContain(SUGGEST_TAG);
    expect(company.thresholds).toHaveLength(5);
    const map = postureMapping(company);
    expect(map.find((m) => m.id === 'D3')?.to).toBe('Ngưỡng 1');
    expect(map.find((m) => m.id === 'D2')?.to).toBe('Ngưỡng 5');
    expect(map.find((m) => m.id === 'D4')?.to).toBe('Danh sách rủi ro');
    const rows = evaluatePosture(base);
    expect(rows.map((r) => r.id)).toEqual(expect.arrayContaining(['D2', 'D3', 'D4', 'D5']));
  });

  it('mức chủ nói thắng gợi ý và bỏ nhãn gợi ý', () => {
    const owned = applyPosture(company, { D3: 6 });
    const t1 = owned.thresholds.find((t) => t.id === 't1');
    expect(t1?.limit).toBe(6);
    expect(t1?.label).not.toContain(SUGGEST_TAG);
    expect(owned.posture?.items.find((i) => i.id === 'D3')?.prov.status).toBe('owner');
    expect(owned.posture?.items.find((i) => i.id === 'D3')?.suggested).toBe(false);
    // Gọi lại không làm mất mức chủ đã nói.
    expect(applyPosture(owned).thresholds.find((t) => t.id === 't1')?.limit).toBe(6);
  });

  it('khách lớn nhất chưa biết thì ngưỡng 4 chưa đo, không bịa phần trăm', () => {
    expect(base.get('thr.unmeasured')).toBe(1);
    expect(company.assumptions.find((a) => a.id === 'top_client_revenue')?.prov?.status).toBe('missing');
    expect(company.thresholds.find((t) => t.nodeId === 'conc.topClient')?.unmeasured).toBe(true);
  });

  it('ràng buộc E5 gắn cờ đúng tên trần', () => {
    const flags = checkCaps(base);
    const e5 = flags.filter((f) => f.cap === 'E5');
    expect(e5.length).toBeGreaterThan(0);
    expect(e5[0].name).toBe('Khung thời gian');
    expect(e5[0].message).toContain('Vượt trần E5 Khung thời gian');
  });

  it('vượt E1 vốn dùng được thì cờ nêu trần E1', () => {
    const tight = {
      ...company,
      caps: {
        ...(company.caps as NonNullable<typeof company.caps>),
        capital: { usableCash: 1 * TY, loanHeadroom: 1 * TY, equityCall: 0, prov: { status: 'owner' as const } },
      },
    };
    const { flags } = checkOption(tight, { overrides: { 'expand.more': 1 } });
    const e1 = flags.find((f) => f.cap === 'E1');
    expect(e1?.name).toBe('Vốn dùng được');
    expect(e1?.needed).toBeGreaterThan(e1?.limit ?? 0);
    expect(checkOption(company, { overrides: { 'expand.more': 1 } }).flags.some((f) => f.cap === 'E1')).toBe(false);
  });

  it('vượt E3 tuyển thêm và E9 việc lớn làm ngay thì cờ nêu đúng trần', () => {
    const hired = {
      ...company,
      staff: company.staff.map((d, i) => (i === 0 ? { ...d, headcountPlan: d.headcountBase + 800 } : d)),
    };
    expect(checkOption(hired).flags.find((f) => f.cap === 'E3')?.name).toBe('Con người');
    const bigs = {
      ...company,
      budget: [
        ...company.budget,
        ...['a1', 'a2', 'a3'].map((id, i) => ({
          id: `cx${i}`,
          label: `Đầu tư ${i}`,
          dept: company.staff[0].name,
          isCapex: true,
          amount: 1 * TY,
          startMonth: 3,
          endMonth: 4,
          activityId: id,
        })),
      ],
      calendar: [
        ...company.calendar,
        ...['a1', 'a2', 'a3'].map((id, i) => ({
          id,
          dept: company.staff[0].name,
          label: `Việc lớn ${i + 1}`,
          startMonth: 3,
          endMonth: 6,
          owner: 'Giám đốc',
          nodeIds: ['opening_cash'],
        })),
      ],
    };
    const e9 = checkOption(bigs).flags.find((f) => f.cap === 'E9');
    expect(e9?.name).toBe('Sức của đội quản lý');
    expect(e9?.limit).toBe(2);
  });

  it('vượt E2 công suất: dùng 95% ở năm gốc rồi tăng trưởng mạnh thì gắn cờ công suất', () => {
    const d: Dossier = {
      ...hoaPhatDossier,
      items: hoaPhatDossier.items.map((it) =>
        it.elementId === 'C7' ? { ...it, figures: [{ label: 'Mức sử dụng công suất', value: 95, unit: '%', period: '2024' }] } : it,
      ),
    };
    const hot = build(d).company;
    const { flags } = checkOption(hot, { overrides: { existing_growth_delta: 0.3 } });
    const e2 = flags.find((f) => f.cap === 'E2');
    expect(e2?.name).toBe('Công suất');
    expect(checkOption(company).flags.some((f) => f.cap === 'E2')).toBe(false);
  });

  it('điểm xem lại: lấy giới hạn ngưỡng có nguồn, giả định không có mức lệch thì không đặt số', () => {
    const triggers = reviewTriggers(base);
    const fromThreshold = triggers.filter((t) => t.from === 'threshold');
    expect(fromThreshold.length).toBeGreaterThan(0);
    for (const t of fromThreshold) {
      expect(t.at).not.toBeNull();
    }
    const rate = triggers.find((t) => t.id === 'trg.interest_rate');
    expect(rate?.at).toBeNull();
    expect(rate?.text).toContain('chưa có mức lệch');
    expect(rate?.cite).toBe('C6');
    // Số suy ra thì dù có mức lệch cũng chưa đặt số: số hiện tại chưa có nguồn trực tiếp.
    const withTol = applyPosture(company, { tolerances: { interest_rate: 0.01, payroll_delta: 0.02 } });
    const list = reviewTriggers(evaluateCompany(withTol, { scenarioId: 'base' }));
    expect(list.find((t) => t.id === 'trg.interest_rate')?.at).toBeNull();
    const wage = list.find((t) => t.id === 'trg.payroll_delta');
    expect(wage?.at).toBeCloseTo((wage?.now ?? 0) + 0.02, 6);
    expect(wage?.cite).toBe('A11');
  });

  it('báo cáo nói từng số đã đổ vào đâu', () => {
    const targets = report.map((r) => r.target);
    expect(targets).toEqual(expect.arrayContaining(['Bảng 1', 'Bảng 2', 'Bảng 3', 'Bảng 4', 'Bảng 5', 'Bảng 6', 'Bảng 7']));
    const text = JSON.stringify(report);
    expect(text).not.toContain(String.fromCharCode(0x2014));
  });

  it('công ty dựng xong vẫn chạy đủ ba kịch bản, đồ thị không có số vô hạn', () => {
    for (const scenarioId of ['conservative', 'base', 'stretch'] as const) {
      const r = evaluateCompany(company, { scenarioId });
      for (const k of ['pl.revenue', 'pl.ebit', 'pl.net', 'cash.minBalance']) {
        expect(Number.isFinite(r.get(k))).toBe(true);
      }
    }
  });
});
