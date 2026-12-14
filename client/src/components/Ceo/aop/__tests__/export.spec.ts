import { aop } from 'librechat-data-provider';
import { buildSheetDelimited, CASH_ROW_LABELS } from '../companyBridge';

type Row = { label: string; values: number[] };

function cashSection(tsv: string): Row[] {
  const lines = tsv.split('\n').map((line) => line.split('\t').map((c) => c.replace(/^"|"$/g, '')));
  const start = lines.findIndex((cells) => cells[0].startsWith('Dòng tiền 12 tháng'));
  expect(start).toBeGreaterThan(-1);
  const rows: Row[] = [];
  for (const cells of lines.slice(start + 1)) {
    if (cells[0] === '') {
      break;
    }
    rows.push({ label: cells[0], values: cells.slice(1, 13).map(Number) });
  }
  return rows;
}

describe('Sheet 6 export', () => {
  it.each(aop.PRESET_IDS)(
    'lists every cash line the screen shows, adding up to the net for %s',
    (id) => {
      const company = aop.buildPreset(id);
      const result = aop.evaluateCompany(company);
      const rows = cashSection(buildSheetDelimited(6, company, result, '\t'));

      const net = rows.find((r) => r.label === 'Dòng tiền ròng trong tháng');
      const balance = rows.find((r) => r.label === 'Số dư tiền cuối tháng');
      expect(net).toBeDefined();
      expect(balance).toBeDefined();

      const shown = aop.CASH_STREAMS.filter((stream) =>
        aop.MONTHS.some((m) => result.get(aop.monthId(`cash.${stream.key}`, m)) !== 0),
      );
      const streams = rows.slice(0, rows.indexOf(net as Row));
      expect(streams.map((r) => r.label)).toEqual(
        shown.map((s) => CASH_ROW_LABELS[s.key] ?? s.label),
      );

      aop.MONTHS.forEach((m, i) => {
        const sum = streams.reduce((s, r) => s + r.values[i], 0);
        expect(Math.abs(sum - (net as Row).values[i])).toBeLessThan(1);
        const before = i === 0 ? result.get('cash.opening') : (balance as Row).values[i - 1];
        expect(Math.abs(before + (net as Row).values[i] - (balance as Row).values[i])).toBeLessThan(
          1,
        );
        expect(m).toBe(i + 1);
      });
    },
  );

  it('carries interest and corporate tax when the company pays them', () => {
    const company = aop.buildPreset('phu-an');
    const tsv = buildSheetDelimited(6, company, aop.evaluateCompany(company), '\t');
    expect(tsv).toContain(`"${CASH_ROW_LABELS['financing.recurring']}"`);
    expect(tsv).toContain(`"${CASH_ROW_LABELS['tax.recurring']}"`);
  });
});

describe('Sheet 6 export with other income', () => {
  it('shows the other-income row in profit and in cash, still adding up', () => {
    const preset = aop.buildPreset('phu-an');
    const company = {
      ...preset,
      assumptions: preset.assumptions.map((a) =>
        a.id === 'other_income' ? { ...a, value: 1_200_000_000 } : a,
      ),
    };
    const result = aop.evaluateCompany(company);
    const tsv = buildSheetDelimited(6, company, result, '\t');
    const plLine = tsv.split('\n').find((line) => line.startsWith('"Thu nhập khác"\t'));
    expect(plLine?.split('\t')[1]).toBe(`"${result.get('pl.otherIncome')}"`);
    expect(result.get('pl.otherIncome')).toBe(1_200_000_000);

    const rows = cashSection(tsv);
    const net = rows.find((r) => r.label === 'Dòng tiền ròng trong tháng') as Row;
    const streams = rows.slice(0, rows.indexOf(net));
    expect(streams.map((r) => r.label)).toContain(CASH_ROW_LABELS['operating.oneOff']);
    aop.MONTHS.forEach((_, i) => {
      const sum = streams.reduce((s, r) => s + r.values[i], 0);
      expect(Math.abs(sum - net.values[i])).toBeLessThan(1);
    });
  });

  it('leaves the other-income row out when there is none', () => {
    const company = aop.buildPreset('retail-chain');
    const tsv = buildSheetDelimited(6, company, aop.evaluateCompany(company), '\t');
    expect(tsv).not.toContain('"Thu nhập khác"');
  });
});

describe('Sheet 3 export', () => {
  it('names the demand row as the screen does', () => {
    const company = aop.buildPreset('english-center');
    const tsv = buildSheetDelimited(3, company, aop.evaluateCompany(company), '\t');
    expect(tsv).toContain('"Nhu cầu cần đáp ứng"');
    expect(tsv).not.toContain('Nhu cầu đặt hàng');
  });
});

describe('Spreadsheet export formula-injection protection', () => {
  it('neutralizes formula prefixes on string cells while keeping signed numeric cells intact', () => {
    const preset = aop.buildPreset('phu-an');
    const company = {
      ...preset,
      items: preset.items.map((it, idx) =>
        idx === 0 ? { ...it, name: '=HYPERLINK("https://evil.example","Click")' } : it,
      ),
    };
    const tsv = buildSheetDelimited(1, company, aop.evaluateCompany(company), '\t');
    expect(tsv).toContain(`"'=HYPERLINK(""https://evil.example"",""Click"")"`);
    expect(tsv).not.toContain(`"=HYPERLINK(`);
  });
});
