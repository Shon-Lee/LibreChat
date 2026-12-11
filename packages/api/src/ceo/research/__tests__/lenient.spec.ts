import { ObservedUrls, normalizeSection } from '../normalize';
import { parseSectionReply } from '../lenient';
import { CeoAiError } from '../../ai/types';

const NOW = new Date('2026-12-11T00:00:00Z');
const URL1 = 'https://congty.example.vn/bao-cao-2025.pdf';
const item = (id: string, summary = 'Có số liệu năm 2025.') => ({ elementId: id, status: 'sourced', summary, sources: [{ title: 'Báo cáo', url: URL1, page: 12 }], basis: [], affects: [], entries: [] });
const ids = (v: unknown): string[] => ((v as { items: Array<{ elementId: string }> }).items ?? []).map((i) => i.elementId);

describe('reading the reply of a search round', () => {
  it('reads a plain object, a code fence and a sentence before the object as before', () => {
    const body = JSON.stringify({ items: [item('D4')] });
    expect(ids(parseSectionReply(body))).toEqual(['D4']);
    expect(ids(parseSectionReply('```json\n' + body + '\n```'))).toEqual(['D4']);
    expect(ids(parseSectionReply('Đây là kết quả:\n' + body))).toEqual(['D4']);
  });

  it('accepts trailing commas, and a top-level array of items', () => {
    const withCommas = '{"items":[{"elementId":"D4","status":"missing","summary":"Chưa thấy nguồn.",},],}';
    expect(ids(parseSectionReply(withCommas))).toEqual(['D4']);
    expect(ids(parseSectionReply(JSON.stringify([item('D4'), item('D6')])))).toEqual(['D4', 'D6']);
    expect(ids(parseSectionReply('Kết quả: ```json\n' + JSON.stringify([item('E1')]) + '\n```'))).toEqual(['E1']);
  });

  it('keeps a comma that sits inside a string', () => {
    const got = parseSectionReply('{"items":[{"elementId":"D4","status":"missing","summary":"a, ]b, }c",}]}') as { items: Array<{ summary: string }> };
    expect(got.items[0].summary).toBe('a, ]b, }c');
  });

  it('takes every whole item out of a reply that has stray tool-call text between them, and drops nothing else', () => {
    const junk = `{"items":[${JSON.stringify(item('D4'))}</parameter>\n</invoke>\n</invoke>\n\nTôi cần thêm thông tin.\n${JSON.stringify(item('D6'))}</parameter>\n</invoke>\n${JSON.stringify(item('E1'))}]}`;
    expect(() => JSON.parse(junk)).toThrow();
    expect(ids(parseSectionReply(junk))).toEqual(['D4', 'D6', 'E1']);
  });

  it('takes the items that were finished before the reply was cut, and the company object when it came first', () => {
    const cut = `{"company":{"name":"Công ty Mẫu","listed":false},"items":[${JSON.stringify(item('C1'))},${JSON.stringify(item('C3'))},{"elementId":"C4","status":"sourced","summary":"Bán hạt đi`;
    const got = parseSectionReply(cut) as { items: unknown[]; company?: { name: string } };
    expect(ids(got)).toEqual(['C1', 'C3']);
    expect(got.company?.name).toBe('Công ty Mẫu');
  });

  it('braces and quotes inside a string do not end an item early', () => {
    const odd = item('D4', 'Tại điều khoản "A} {B" vay 100 tỷ đồng, ghi { trong chuỗi.');
    const got = parseSectionReply(`{"items":[${JSON.stringify(odd)}</parameter>${JSON.stringify(item('D6'))}]}`) as { items: Array<{ summary: string }> };
    expect(got.items.map((i) => i.summary)[0]).toContain('A} {B');
    expect(got.items).toHaveLength(2);
  });

  it('a reply that is only prose, or has no whole item, is still CEO_AI_INVALID', () => {
    for (const text of ['Tôi chưa có số nào của công ty để đặt cạnh giá vàng.', '', '{"items":[{"elementId":"D4","status":"sou']) {
      let caught: unknown;
      try {
        parseSectionReply(text);
      } catch (e) {
        caught = e;
      }
      expect(caught).toBeInstanceOf(CeoAiError);
      expect((caught as CeoAiError).code).toBe('CEO_AI_INVALID');
    }
  });

  it('the items salvaged still go through every rule: a source that was never opened is dropped', () => {
    const junk = `{"items":[${JSON.stringify(item('D4'))}</parameter>\n${JSON.stringify(item('D6'))}]}`;
    const out = normalizeSection(junk, { allowed: ['D4', 'D6'], observed: new ObservedUrls([]), now: NOW, host: 'congty.example.vn' });
    expect(out.items.map((i) => i.elementId)).toEqual(['D4', 'D6']);
    expect(out.items.every((i) => i.status !== 'sourced')).toBe(true);
  });
});
