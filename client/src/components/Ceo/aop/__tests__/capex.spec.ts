import { aop } from 'librechat-data-provider';
import { buildSheetDelimited, capexRows } from '../companyBridge';

type Company = ReturnType<typeof aop.buildPreset>;

function withAssumption(company: Company, nodeId: string, value: number): Company {
  return {
    ...company,
    assumptions: company.assumptions.map((a) => (a.id === nodeId ? { ...a, value } : a)),
  };
}

describe('Sheet 5 large-asset lines', () => {
  it.each(aop.PRESET_IDS)('add up to the yearly total for %s with and without the expansion', (id) => {
    const preset = aop.buildPreset(id);
    const option = preset.capacity.expandOptions[0];
    expect(option).toBeDefined();

    const shipped = aop.evaluateCompany(preset);
    const shippedRows = capexRows(preset, shipped);
    const pending = shippedRows.find((r) => r.expansion);
    expect(pending).toMatchObject({ month: null, counted: 0, planned: option.capex });
    expect(shippedRows.reduce((s, r) => s + r.counted, 0)).toBe(shipped.get('capex.total'));

    const expanded = withAssumption(preset, aop.expandId(option.id), 5);
    const result = aop.evaluateCompany(expanded);
    const rows = capexRows(expanded, result);
    expect(rows.find((r) => r.expansion)).toMatchObject({ month: 5, counted: option.capex });
    expect(rows.reduce((s, r) => s + r.counted, 0)).toBe(result.get('capex.total'));
    expect(result.get('capex.total')).toBe(shipped.get('capex.total') + option.capex);
  });

  it('exports an unscheduled expansion as not yet spent instead of a month', () => {
    const company = aop.buildPreset('phu-an');
    const option = company.capacity.expandOptions[0];
    const csv = buildSheetDelimited(5, company, aop.evaluateCompany(company), ',');
    expect(csv).toContain(`Mở thêm công suất: ${option.name}`);
    expect(csv).toContain('Chưa lên lịch');
    expect(csv).toContain(`Chưa chi (dự kiến ${option.capex})`);
  });
});
