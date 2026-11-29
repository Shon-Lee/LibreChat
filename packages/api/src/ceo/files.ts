import path from 'node:path';
import * as XLSX from 'xlsx';
import { mkdir, writeFile } from 'node:fs/promises';
import { CEO_LIMITS, foldVietnamese } from 'librechat-data-provider';
import type { CeoFile, CeoFileKind, CeoFileNumber } from 'librechat-data-provider';
import { assertSafeZipSize } from '../files/documents/zipSafety';
import { parseVnNumber } from './advisor/numbers';

export type CeoUploadErrorCode = 'CEO_FILE_TYPE' | 'CEO_FILE_TOO_LARGE';

const RULES: Record<string, { kind: CeoFileKind; maxBytes: number }> = {
  '.xlsx': { kind: 'sheet', maxBytes: CEO_LIMITS.fileBytes },
  '.xls': { kind: 'sheet', maxBytes: CEO_LIMITS.fileBytes },
  '.csv': { kind: 'sheet', maxBytes: CEO_LIMITS.fileBytes },
  '.pdf': { kind: 'pdf', maxBytes: CEO_LIMITS.fileBytes },
  '.jpg': { kind: 'image', maxBytes: CEO_LIMITS.imageBytes },
  '.jpeg': { kind: 'image', maxBytes: CEO_LIMITS.imageBytes },
  '.png': { kind: 'image', maxBytes: CEO_LIMITS.imageBytes },
  '.webp': { kind: 'image', maxBytes: CEO_LIMITS.imageBytes },
};

/** Largest upload any type accepts; the multer limit in the wiring. */
export const CEO_MAX_UPLOAD_BYTES: number = CEO_LIMITS.fileBytes;

const MAX_SHEETS = 10;
const MAX_ROWS_PER_SHEET = 5000;
const MAX_PDF_PAGES = 50;
const PRIORITY =
  /doanh thu|doanh so|chi phi|\blai\b|loi nhuan|\btien\b|\bno\b|cong no|luong|ton kho/;

export type CeoUploadCheck =
  | { ok: true; kind: CeoFileKind; ext: string }
  | { ok: false; error: { code: CeoUploadErrorCode } };

/** Type and size rules by extension (the client filename is never used as a path). */
export function checkCeoUpload(name: string, size: number): CeoUploadCheck {
  const ext = path.extname(name).toLowerCase();
  const rule = RULES[ext];
  if (!rule) {
    return { ok: false, error: { code: 'CEO_FILE_TYPE' } };
  }
  if (size > rule.maxBytes) {
    return { ok: false, error: { code: 'CEO_FILE_TOO_LARGE' } };
  }
  return { ok: true, kind: rule.kind, ext };
}

export type ParsedCeoFile = Pick<CeoFile, 'readStatus' | 'summary' | 'numbers' | 'note'>;

/** Text of each PDF page (up to `maxPages`) plus the document's page count. */
export type PdfTextExtractor = (
  data: Uint8Array,
  maxPages: number,
) => Promise<{ pages: string[]; total: number }>;

const UNIT_PATTERNS: [RegExp, string][] = [
  [/%|phan tram|\bty le\b/, '%'],
  [/\bty\b/, 'tỷ'],
  [/trieu|\btr\b/, 'triệu'],
  [/nghin|ngan/, 'nghìn'],
  [/\bdong\b|\bvnd\b/, 'đồng'],
];

function unitOf(text: string): string {
  const folded = foldVietnamese(text);
  return UNIT_PATTERNS.find(([pattern]) => pattern.test(folded))?.[1] ?? '';
}

/** Counts ("Số khách hàng", "số lượng", people, days) never inherit a sheet-wide money unit. */
const COUNT_LABEL = /^so\b|\bso luong\b|\bnguoi\b|\bngay\b|\blan\b/;
const isCountLabel = (label: string) => COUNT_LABEL.test(foldVietnamese(label));

const NUMBER_TEXT = /^-?\d{1,3}([.,]\d{3})+([.,]\d+)?$|^-?\d+([.,]\d+)?$/;

function cellNumber(cell: unknown): number | undefined {
  if (typeof cell === 'number' && Number.isFinite(cell)) {
    return cell;
  }
  if (typeof cell === 'string') {
    const trimmed = cell.trim().replace(/\s/g, '');
    if (NUMBER_TEXT.test(trimmed)) {
      const value = parseVnNumber(trimmed.replace(/^-/, ''));
      if (!Number.isFinite(value)) {
        return undefined;
      }
      return trimmed.startsWith('-') ? -value : value;
    }
  }
  return undefined;
}

const isLabel = (cell: unknown): cell is string =>
  typeof cell === 'string' && /\p{L}/u.test(cell) && cell.trim().length > 1;

interface Candidate extends CeoFileNumber {
  priority: number;
  order: number;
}

function pick(candidates: Candidate[]): { numbers: CeoFileNumber[]; truncated: boolean } {
  const sorted = [...candidates].sort((a, b) => a.priority - b.priority || a.order - b.order);
  return {
    numbers: sorted
      .slice(0, CEO_LIMITS.fileNumbers)
      .map(({ label, value, unit, where }) => ({ label, value, unit, where })),
    truncated: sorted.length > CEO_LIMITS.fileNumbers,
  };
}

const candidate = (
  label: string,
  value: number,
  unit: string,
  where: string,
  order: number,
): Candidate => {
  const clean = label.trim().replace(/\s+/g, ' ').slice(0, 200);
  return {
    label: clean,
    value,
    unit,
    where,
    priority: PRIORITY.test(foldVietnamese(clean)) ? 0 : 1,
    order,
  };
};

const BOM = new RegExp(`^${String.fromCharCode(0xfeff)}`);

async function parseSheet(ext: string, buffer: Buffer): Promise<ParsedCeoFile> {
  if (ext === '.xlsx' && buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b) {
    await assertSafeZipSize(buffer, { name: 'spreadsheet' });
  }
  // CSV is read as text with raw values so "3,1" keeps its Vietnamese decimal comma.
  const workbook =
    ext === '.csv'
      ? XLSX.read(buffer.toString('utf8').replace(BOM, ''), { type: 'string', raw: true })
      : XLSX.read(buffer, { type: 'buffer' });
  const names = workbook.SheetNames.slice(0, MAX_SHEETS);
  let truncated = workbook.SheetNames.length > MAX_SHEETS;
  let rowCount = 0;
  const candidates: Candidate[] = [];
  for (const name of names) {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[name], {
      header: 1,
      raw: true,
      blankrows: false,
      defval: null,
    });
    if (rows.length > MAX_ROWS_PER_SHEET) {
      truncated = true;
    }
    const kept = rows.slice(0, MAX_ROWS_PER_SHEET);
    rowCount += kept.length;
    const sheetUnit = unitOf(
      kept
        .slice(0, 3)
        .flat()
        .filter((cell): cell is string => typeof cell === 'string')
        .join(' '),
    );
    kept.forEach((row, index) => {
      const label = row.find(isLabel);
      if (!label) {
        return;
      }
      let value: number | undefined;
      for (let i = row.length - 1; i >= 0 && value === undefined; i--) {
        value = cellNumber(row[i]);
      }
      if (value === undefined) {
        return;
      }
      candidates.push(
        candidate(
          label,
          value,
          unitOf(label) || (isCountLabel(label) ? '' : sheetUnit),
          `Bảng "${name}", dòng ${index + 1}`,
          candidates.length,
        ),
      );
    });
  }
  const picked = pick(candidates);
  return {
    readStatus: truncated || picked.truncated ? 'partial' : 'read',
    summary: `${names.length} bảng, ${rowCount} dòng`,
    numbers: picked.numbers,
    ...(candidates.length === 0 ? { note: 'Không thấy dòng nào có cả chữ và số.' } : {}),
  };
}

const PDF_LINE =
  /^(.*?\p{L}.*?)[\s:=.…\-–]+(-?\d{1,3}(?:[.,]\d{3})+(?:[.,]\d+)?|-?\d+(?:[.,]\d+)?)\s*(tỷ|triệu|tr|đồng|đ|VND|%)?\s*$/iu;

const defaultPdfExtractor: PdfTextExtractor = async (data, maxPages) => {
  // pdfjs-dist ships ESM only; loaded on demand like files/documents/crud.ts.
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdf = await getDocument({ data, isEvalSupported: false }).promise;
  const pages: string[] = [];
  for (let i = 1; i <= Math.min(pdf.numPages, maxPages); i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    let text = '';
    for (const item of content.items) {
      if ('str' in item) {
        text += item.str + (item.hasEOL ? '\n' : ' ');
      }
    }
    pages.push(text);
  }
  return { pages, total: pdf.numPages };
};

async function parsePdf(buffer: Buffer, extract: PdfTextExtractor): Promise<ParsedCeoFile> {
  const { pages, total } = await extract(new Uint8Array(buffer), MAX_PDF_PAGES);
  if (!pages.some((page) => page.trim())) {
    return {
      readStatus: 'unread',
      summary: `${total} trang, không có chữ`,
      numbers: [],
      note: 'File không có chữ để đọc (có thể là bản chụp). Em đã lưu lại.',
    };
  }
  const candidates: Candidate[] = [];
  pages.forEach((page, pageIndex) => {
    page.split(/\n+/).forEach((line, lineIndex) => {
      const match = PDF_LINE.exec(line.trim());
      if (!match) {
        return;
      }
      const value = cellNumber(match[2]);
      if (value === undefined) {
        return;
      }
      candidates.push(
        candidate(
          match[1],
          value,
          match[3] ? unitOf(match[3]) || match[3] : unitOf(match[1]),
          `Trang ${pageIndex + 1}, dòng ${lineIndex + 1}`,
          candidates.length,
        ),
      );
    });
  });
  const picked = pick(candidates);
  return {
    readStatus: total > MAX_PDF_PAGES || picked.truncated ? 'partial' : 'read',
    summary: `${pages.length} trang`,
    numbers: picked.numbers,
  };
}

/** Reads numbers from an upload; photos are stored unread with an honest note. */
export async function parseCeoFile(
  kind: CeoFileKind,
  ext: string,
  buffer: Buffer,
  extractPdf: PdfTextExtractor = defaultPdfExtractor,
): Promise<ParsedCeoFile> {
  if (kind === 'sheet') {
    return parseSheet(ext, buffer);
  }
  if (kind === 'pdf') {
    return parsePdf(buffer, extractPdf);
  }
  return {
    readStatus: 'unread',
    summary: 'Ảnh đã lưu',
    numbers: [],
    note: 'Bản chạy thử chưa đọc được ảnh và chữ viết tay. Anh/chị gõ giúp 1–2 số chính.',
  };
}

const HEX_ID = /^[a-f0-9]{24}$/i;

/** `<uploadDir>/<userId>/<companyId>/<fileId><ext>`, built only from validated ids. */
export function ceoFilePath(
  uploadDir: string,
  ids: { userId: string; companyId: string; fileId: string },
  ext: string,
): string {
  if (![ids.userId, ids.companyId, ids.fileId].every((id) => HEX_ID.test(id)) || !RULES[ext]) {
    throw new Error('CEO_FILE_PATH_INVALID');
  }
  const root = path.resolve(uploadDir);
  const target = path.join(root, ids.userId, ids.companyId, `${ids.fileId}${ext}`);
  if (!target.startsWith(root + path.sep)) {
    throw new Error('CEO_FILE_PATH_INVALID');
  }
  return target;
}

export async function storeCeoFile(target: string, buffer: Buffer): Promise<void> {
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, buffer, { flag: 'wx' });
}
