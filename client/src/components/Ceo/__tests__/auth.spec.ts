import { request } from 'librechat-data-provider';
import { readIntakeFile } from '../intake/files';

const units = { wcLabel: 'Công nợ khách chưa thu', unitName: 'triệu thùng' };

function xlsx(): File {
  const bytes = new Uint8Array([80, 75, 3, 4]);
  return { name: 'so-ban-hang.xlsx', arrayBuffer: async () => bytes.buffer } as unknown as File;
}

describe('intake Excel upload carries the sign-in token', () => {
  const original = global.fetch;

  afterEach(() => {
    global.fetch = original;
    jest.restoreAllMocks();
  });

  it('sends the workbook through the authenticated request, never a bare fetch', async () => {
    const bare = jest.fn();
    global.fetch = bare as unknown as typeof fetch;
    const parsed = { ok: true, facts: {}, rows: [] };
    const authed = jest
      .spyOn(request, 'authenticatedFetch')
      .mockResolvedValue({ ok: true, json: async () => parsed } as unknown as Response);

    const result = await readIntakeFile(xlsx(), 'co 1', units);

    expect(authed).toHaveBeenCalledTimes(1);
    const [url, init] = authed.mock.calls[0];
    expect(url).toBe('/api/ceo/companies/co%201/aop/ingest');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toMatchObject({
      kind: 'intake_xlsx',
      sourceName: 'so-ban-hang.xlsx',
      base64: 'UEsDBA==',
    });
    expect(bare).not.toHaveBeenCalled();
    expect(result).toEqual(parsed);
  });

  it('turns a refused upload into a plain message', async () => {
    jest.spyOn(request, 'authenticatedFetch').mockResolvedValue({
      ok: false,
      json: async () => ({ ok: false, error: 'Không đọc được tệp.' }),
    } as unknown as Response);

    await expect(readIntakeFile(xlsx(), 'co-1', units)).resolves.toEqual({
      ok: false,
      error: 'Không đọc được tệp.',
    });
  });
});
