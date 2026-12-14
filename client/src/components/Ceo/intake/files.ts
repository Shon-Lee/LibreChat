import { aop, request } from 'librechat-data-provider';

type ParsedOk = Extract<aop.ParsedIntakeSpreadsheetResult, { ok: true }>;
type ProfileUnits = Pick<aop.IntakeCompanyProfile, 'wcLabel' | 'unitName'>;

const toBase64 = (buf: ArrayBuffer): string => {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
};

/**
 * Reads an intake attachment: Excel goes through the server workbook reader, CSV/TSV/MISA
 * text is parsed in the browser, and PDF is refused with a plain next step.
 */
export async function readIntakeFile(
  file: File,
  companyId: string,
  units: ProfileUnits,
): Promise<aop.ParsedIntakeSpreadsheetResult> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'pdf') {
    return {
      ok: false,
      error: `Tệp PDF "${file.name}" chưa trích xuất số tự động để tránh đọc nhầm bảng. Anh/chị hãy xuất bảng sang Excel (.xlsx) hoặc CSV/TSV, hoặc gõ vài con số chính vào ô trò chuyện.`,
    };
  }

  if (ext === 'xlsx' || ext === 'xls') {
    try {
      const res = await request.authenticatedFetch(
        `/api/ceo/companies/${encodeURIComponent(companyId)}/aop/ingest`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            kind: 'intake_xlsx',
            sourceName: file.name,
            base64: toBase64(await file.arrayBuffer()),
            wcLabel: units.wcLabel,
            unitName: units.unitName,
          }),
        },
      );
      const data = (await res.json().catch(() => ({}))) as aop.ParsedIntakeSpreadsheetResult & {
        code?: string;
        message?: string;
      };
      if (!res.ok || !data.ok) {
        if (
          res.status === 429 ||
          data.code === 'CEO_RATE_LIMITED' ||
          data.code === 'ANON_RATE_LIMITED'
        ) {
          return {
            ok: false,
            error:
              'Anh/chị đang tải quá nhiều lượt trong giờ này. Đợi vài phút rồi thử lại, hoặc lưu sang CSV để đọc ngay trên máy.',
          };
        }
        if (
          res.status === 413 ||
          data.code === 'CEO_ZIP_TOO_LARGE' ||
          data.code === 'CEO_ZIP_TOO_MANY_ENTRIES' ||
          data.code === 'CEO_FILE_TOO_LARGE'
        ) {
          return {
            ok: false,
            error:
              'Tệp Excel quá lớn hoặc chứa quá nhiều dữ liệu nén. Anh/chị tách bớt bảng hoặc xuất lại thành CSV rồi tải lên nhé.',
          };
        }
        const fallback = 'error' in data ? data.error : 'Không đọc được tệp Excel đã chọn.';
        return { ok: false, error: data.message ?? fallback };
      }
      return data;
    } catch {
      return {
        ok: false,
        error:
          'Không kết nối được bộ đọc Excel. Anh/chị có thể lưu tệp sang định dạng CSV hoặc TSV để đọc trực tiếp trên trình duyệt.',
      };
    }
  }

  const rawText = await file.text();
  return aop.parseIntakeSpreadsheetText(file.name, rawText, units.wcLabel, units.unitName);
}

/** The bundled sample sales book (MISA export layout) built from the bundled preset catalogue. */
export function readSampleMisaBook(units: ProfileUnits): aop.ParsedIntakeSpreadsheetResult {
  const preset = aop.buildPreset('phu-an');
  const parsed = aop.parseIntakeSpreadsheetText(
    aop.SAMPLE_MISA_FILE_NAME,
    aop.buildMisaSampleText(preset),
    units.wcLabel,
    units.unitName,
  );
  if (!parsed.ok) {
    return parsed;
  }
  const withName: ParsedOk = {
    ...parsed,
    extractedFacts: {
      ...parsed.extractedFacts,
      name: { label: 'Tên doanh nghiệp', value: preset.name, unit: '', source: 'Từ tệp đính kèm' },
    },
  };
  return withName;
}
