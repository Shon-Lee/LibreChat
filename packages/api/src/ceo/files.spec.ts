import os from 'node:os';
import path from 'node:path';
import * as XLSX from 'xlsx';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { checkCeoUpload, parseCeoFile, ceoFilePath, storeCeoFile } from './files';

function workbook(rows: unknown[][], sheet = 'Kết quả'): Buffer {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), sheet);
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

const ids = { userId: 'a'.repeat(24), companyId: 'b'.repeat(24), fileId: 'c'.repeat(24) };

describe('CEO file intake', () => {
  it('accepts known types by extension and size only', () => {
    expect(checkCeoUpload('Báo cáo.XLSX', 1000)).toEqual({ ok: true, kind: 'sheet', ext: '.xlsx' });
    expect(checkCeoUpload('so.pdf', 1000)).toMatchObject({ ok: true, kind: 'pdf' });
    expect(checkCeoUpload('anh.jpg', 11 * 1024 * 1024)).toEqual({
      ok: false,
      error: { code: 'CEO_FILE_TOO_LARGE' },
    });
    expect(checkCeoUpload('virus.exe', 10)).toEqual({
      ok: false,
      error: { code: 'CEO_FILE_TYPE' },
    });
    expect(checkCeoUpload('noext', 10)).toMatchObject({ ok: false });
  });

  it('reads labelled numbers from a generated workbook', async () => {
    const buffer = workbook([
      ['Báo cáo kết quả 2026', null, 'Đơn vị: triệu đồng'],
      ['Chỉ tiêu', 'Quý 1', 'Cả năm'],
      ['Doanh thu', 4100, 18200],
      ['Chi phí lương', '1.200', '5.400'],
      ['Ghi chú', 'không có số'],
      ['Tỷ lệ hàng lỗi %', null, 3.5],
      ['Số khách hàng đang mua', null, 64],
    ]);
    const parsed = await parseCeoFile('sheet', '.xlsx', buffer);
    expect(parsed).toMatchObject({ readStatus: 'read', summary: '1 bảng, 7 dòng' });
    expect(parsed.numbers).toEqual(
      expect.arrayContaining([
        { label: 'Doanh thu', value: 18200, unit: 'triệu', where: 'Bảng "Kết quả", dòng 3' },
        { label: 'Chi phí lương', value: 5400, unit: 'triệu', where: 'Bảng "Kết quả", dòng 4' },
        { label: 'Tỷ lệ hàng lỗi %', value: 3.5, unit: '%', where: 'Bảng "Kết quả", dòng 6' },
        { label: 'Số khách hàng đang mua', value: 64, unit: '', where: 'Bảng "Kết quả", dòng 7' },
      ]),
    );
    expect(parsed.numbers.map((entry) => entry.label)).not.toContain('Ghi chú');
  });

  it('reads CSV text and marks oversized sheets partial', async () => {
    const csv = Buffer.from('﻿Chỉ tiêu,Giá trị\nTiền mặt,"3,1"\n', 'utf8');
    const parsed = await parseCeoFile('sheet', '.csv', csv);
    expect(parsed.numbers).toEqual([
      { label: 'Tiền mặt', value: 3.1, unit: '', where: 'Bảng "Sheet1", dòng 2' },
    ]);
    const many = workbook(Array.from({ length: 60 }, (_, index) => [`Dòng ${index}`, index + 1]));
    const partial = await parseCeoFile('sheet', '.xlsx', many);
    expect(partial.readStatus).toBe('partial');
    expect(partial.numbers).toHaveLength(40);
  });

  it('reads number lines from PDF text and is honest about scans and photos', async () => {
    const extract = jest.fn(async () => ({
      pages: ['Doanh thu năm 2026: 18,2 tỷ\nLời chào\nChi phí cố định 620 triệu'],
      total: 1,
    }));
    const parsed = await parseCeoFile('pdf', '.pdf', Buffer.from('%PDF'), extract);
    expect(parsed.numbers).toEqual([
      { label: 'Doanh thu năm 2026', value: 18.2, unit: 'tỷ', where: 'Trang 1, dòng 1' },
      { label: 'Chi phí cố định', value: 620, unit: 'triệu', where: 'Trang 1, dòng 3' },
    ]);
    const scan = await parseCeoFile('pdf', '.pdf', Buffer.from('%PDF'), async () => ({
      pages: ['  '],
      total: 2,
    }));
    expect(scan).toMatchObject({ readStatus: 'unread', numbers: [] });
    expect(await parseCeoFile('image', '.jpg', Buffer.from('x'))).toMatchObject({
      readStatus: 'unread',
      note: expect.stringContaining('chưa đọc được ảnh'),
    });
  });

  it('builds storage paths only from validated ids and never overwrites', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'ceo-files-'));
    try {
      const target = ceoFilePath(root, ids, '.xlsx');
      expect(target).toBe(path.join(root, ids.userId, ids.companyId, `${ids.fileId}.xlsx`));
      expect(() => ceoFilePath(root, { ...ids, fileId: '../../etc' }, '.xlsx')).toThrow();
      expect(() => ceoFilePath(root, ids, '.exe')).toThrow();
      await storeCeoFile(target, Buffer.from('one'));
      await expect(storeCeoFile(target, Buffer.from('two'))).rejects.toMatchObject({
        code: 'EEXIST',
      });
      expect(await readFile(target, 'utf8')).toBe('one');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
