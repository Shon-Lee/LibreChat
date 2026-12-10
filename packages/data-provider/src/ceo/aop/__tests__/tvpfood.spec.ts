import type { IntakeCompanyProfile } from '../intake';
import { describeFact, getIntakeQuestionSpec, parseFactRange, withFactRange } from '../intake';
import { describeInput, listInputs, missingInputs, ownerRange } from '../inputs';
import { tvpFoodDossier } from '../__fixtures__/tvpfood';
import { companyFromDossier } from '../dossierbridge';
import { fmtMoney, fmtMoneyRange } from '../format';
import { extendLadder, ladderNum } from '../scale';
import { genericStarter } from '../generic';
import { evaluateCompany } from '../graph';

const TY = 1e9;

describe('cơ sở nhỏ tư nhân chưa có số tài chính', () => {
  const { company } = companyFromDossier(tvpFoodDossier);

  it('vẫn hỏi chủ doanh thu và số người, không bịa số người', () => {
    const ids = (company.questions ?? []).map((q) => q.id);
    expect(ids).toEqual(expect.arrayContaining(['q-revenue', 'q-staff']));
    const staff = company.facts?.find((f) => f.key === 'staff');
    expect(staff?.value).toBeNull();
    expect(staff?.prov.status).toBe('missing');
    const r = evaluateCompany(company, { scenarioId: 'base' });
    expect(r.get('staff.headcount')).toBe(0);
    expect(missingInputs(company).some((m) => m.id === 'fact.staff')).toBe(true);
    expect(company.scale?.kind).toBe('private');
  });

  it('doanh thu là số làm việc theo ngành, ghi rõ là suy ra từ mặc định', () => {
    const revenue = company.facts?.find((f) => f.key === 'revenue');
    expect(revenue?.prov.status).toBe('inferred');
    expect(revenue?.prov.basis).toContain('mặc định của nhóm ngành');
  });

  it('chưa có số vay và khấu hao thì ghi chưa có, không phải 0 đồng', () => {
    const rows = listInputs(company);
    for (const id of ['debt_balance', 'depreciation_annual']) {
      const row = rows.find((x) => x.id === id);
      expect(row?.prov.status).toBe('missing');
    }
  });

  it('khoảng chủ nói giữ nguyên khi hiển thị, kịch bản dùng hai đầu và chuẩn dùng điểm giữa', () => {
    const owned = ownerRange(company, 'opening_cash', { low: 8 * TY, high: 12 * TY }, 'low');
    const row = listInputs(owned).find((x) => x.id === 'opening_cash');
    expect(describeInput(row as NonNullable<typeof row>)).toBe('8-12 tỷ');
    expect(row?.prov.status).toBe('owner');
    const cash = (id: 'conservative' | 'base' | 'stretch') => evaluateCompany(owned, { scenarioId: id }).get('opening_cash');
    expect(cash('conservative')).toBe(8 * TY);
    expect(cash('base')).toBe(10 * TY);
    expect(cash('stretch')).toBe(12 * TY);
  });

  it('câu trả lời "8-12 tỷ" đọc thành khoảng và hiện lại là khoảng', () => {
    const range = parseFactRange('revenue', '8-12 tỷ');
    expect(range).not.toBeNull();
    const entry = withFactRange({ key: 'revenue', value: null, unit: 'tỷ', source: '' } as never, range as NonNullable<typeof range>, 'ceo');
    expect(describeFact(entry)).toMatch(/^8-12 tỷ$/);
    expect(parseFactRange('revenue', '8 đến 12 tỷ')).toEqual(range);
    expect(parseFactRange('revenue', '12 tỷ')).toBeNull();
    expect(fmtMoneyRange(8 * TY, 12 * TY)).toBe('8-12 tỷ');
  });
});

describe('quy mô: chip, số người và định dạng', () => {
  it('công ty niêm yết không có chip ước số người, nhà máy và chi nhánh nâng sàn số người', () => {
    const big = genericStarter('manufacturing_b2b', { name: 'Tập đoàn lớn', scale: { listed: true } });
    expect(big.facts?.find((f) => f.key === 'staff')?.value).toBeNull();
    expect(big.scale?.kind).toBe('listed');
    const small = genericStarter('manufacturing_b2b', { name: 'Xưởng', scale: { factories: 3, branches: 2 } });
    const staff = small.facts?.find((f) => f.key === 'staff');
    expect(staff?.value).toBeGreaterThanOrEqual(3 * 60 + 2 * 5);
    expect(staff?.prov.status).toBe('inferred');
    expect(staff?.prov.basis).toContain('mặc định của nhóm ngành');
  });

  it('thang số theo quy mô lớn không dừng ở vài nghìn tỷ và dùng dấu chấm hàng nghìn', () => {
    const ladder = extendLadder([1, 2, 5, 10], 138855);
    expect(ladder[ladder.length - 1]).toBeGreaterThanOrEqual(138855 * 4);
    expect(ladderNum(138855)).toBe('138.855');
    expect(ladderNum(138.9)).toBe('138,9');
  });

  it('câu hỏi số người của công ty niêm yết không mời ước theo ngành', () => {
    const profile: IntakeCompanyProfile = {
      archetype: 'manufacturing_b2b',
      sourceInput: 'hoaphat.example.test',
      isSimulatedWebsite: false,
      unreachableUrl: false,
      name: 'Hòa Phát',
      industry: 'Sản xuất thép',
      products: 'thép',
      channels: '',
      customers: 'đại lý',
      location: '',
      unitName: 'tấn',
      wcLabel: '',
    };
    const spec = getIntakeQuestionSpec('staff', profile, undefined, { listed: true, revenueBillions: 138855 });
    expect(spec.chips.some((c) => /ước theo ngành/.test(c.label))).toBe(false);
    const rev = getIntakeQuestionSpec('revenue', profile, undefined, { listed: true, revenueBillions: 138855 });
    const labels = rev.chips.map((c) => c.label).join(' | ');
    expect(labels).toMatch(/\d\.\d{3}/);
  });

  it('số nhỏ và số rất lớn không bao giờ thành "0,0"', () => {
    for (const v of [1, 5000, 30e6, 800e6, 3.2e9, 138855e9, 5e12, 1.2e14]) {
      const s = fmtMoney(v);
      expect(s).not.toMatch(/^0,0 /);
      expect(s).not.toMatch(/NaN|Infinity/);
    }
    expect(fmtMoney(30e6)).toMatch(/^30(,0)? triệu$/);
  });
});
