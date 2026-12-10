const GROUPED = /^\d{1,3}(\.\d{3})+(,\d+)?$/;
const YEAR = /^(199\d|20[0-3]\d|2040)$/;
const UNIT_AFTER = /^\s*(tỷ|triệu|nghìn|tấn|người|%|đồng|USD|VND|m3|m2|km|ha|kg)/i;

const group = (int: string): string => int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** Số viết theo cách Việt, làm tròn có chừng mực: từ 100 trở lên một chữ số thập phân, dưới 100 hai; bỏ số 0 thừa. */
export function viTidy(value: number): string {
  const digits = Math.abs(value) >= 100 ? 1 : 2;
  const rounded = Math.round(value * 10 ** digits) / 10 ** digits;
  const [int, frac] = String(Math.abs(rounded)).split('.');
  return `${rounded < 0 ? '-' : ''}${group(int)}${frac ? `,${frac}` : ''}`;
}

/** Số viết theo cách Việt, đủ tới hai chữ số thập phân: 1324.8 thành "1.324,8", -12.345 thành "-12,35". */
export function viNumber(n: number): string {
  const rounded = Math.round(n * 100) / 100;
  const [int, frac] = String(Math.abs(rounded)).split('.');
  return `${rounded < 0 ? '-' : ''}${group(int)}${frac ? `,${frac}` : ''}`;
}

/** Kết quả của một phép tính, viết gọn: từ 1.000 làm tròn đến chục, từ 100 đến số nguyên, dưới 100 một chữ số thập phân. */
export function viApprox(value: number): string {
  const a = Math.abs(value);
  const rounded = a >= 1000 ? Math.round(value / 10) * 10 : a >= 100 ? Math.round(value) : Math.round(value * 10) / 10;
  const [int, frac] = String(Math.abs(rounded)).split('.');
  return `${rounded < 0 ? '-' : ''}${group(int)}${frac ? `,${frac}` : ''}`;
}

/**
 * Chữ viết cho người đọc: mỗi con số trong đoạn chữ viết theo cách Việt và không quá hai chữ số thập phân.
 * "5156.984370216" thành "5.157", "30,40564400058" thành "30,41", "380000" thành "380.000", "1.08" thành "1,08".
 * Giữ nguyên năm đứng một mình, số đã viết đúng, ngày tháng (21/10/2026), mã (C6, Q3/2026) và số có hơn một dấu chấm không phải cách chia nghìn.
 */
export function tidyNumbers(text: string): string {
  return text.replace(/(?<![\p{L}\d/#_.,])\d[\d.,]*\d(?![\d/\p{L}])|(?<![\p{L}\d/#_.,])\d(?![\d/\p{L}.,])/gu, (raw, at: number) => {
    if (GROUPED.test(raw)) return decimalsOver(raw.split(',')[1]) ? viTidy(Number(raw.replace(/\./g, '').replace(',', '.'))) : raw;
    if (/^\d+,\d+$/.test(raw)) return decimalsOver(raw.split(',')[1]) ? viTidy(Number(raw.replace(',', '.'))) : raw;
    if (/^\d+\.\d+$/.test(raw)) return viTidy(Number(raw));
    if (/^\d{4,}$/.test(raw)) return YEAR.test(raw) && !UNIT_AFTER.test(text.slice(at + raw.length)) ? raw : group(raw);
    return raw;
  });
}

const decimalsOver = (frac: string | undefined): boolean => (frac?.length ?? 0) > 2;
