import type { Dossier } from '../dossier';

/** Hồ sơ thử cho một cơ sở thực phẩm nhỏ, tư nhân, chưa công bố số tài chính nào: hồ sơ chỉ biết công ty làm gì. */
export const tvpFoodDossier: Dossier = {
  id: 'tvpfood-1',
  host: 'tvpfood.example.test',
  companyName: 'TVP Food',
  industry: { label: 'Bán lẻ thực phẩm', archetype: 'trade_retail' },
  createdAt: '2026-12-10T08:00:00.000Z',
  items: [
    {
      elementId: 'C1',
      status: 'sourced',
      summary: 'Cơ sở bán thực phẩm khô và đồ ăn sẵn, chưa niêm yết.',
      sources: [{ title: 'Trang web công ty', url: 'https://example.test/tvpfood' }],
    },
    { elementId: 'C6', status: 'missing', summary: 'Chưa tìm thấy số tài chính công bố.' },
  ],
  openQuestions: [],
  failures: [],
};
