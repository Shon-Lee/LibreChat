import type { CeoAiDeps } from '../ai/types';
import type { SiteSeed } from './store';
import { inspectPublicWebsiteForIntake } from '../onboard';

/** Đọc website bằng bộ đọc sẵn có (trang chủ, giới thiệu, sản phẩm) và rút ra hạt giống cho các lượt tìm web. */
export async function readSiteSeed(url: string, deps: CeoAiDeps): Promise<SiteSeed | null> {
  const read = await inspectPublicWebsiteForIntake(url, globalThis.fetch, deps);
  if (!read.ok) return null;
  const p = read.profile;
  const products = p.products ? p.products.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 8) : [];
  const quotes = (read.ai?.evidence ?? []).map((e) => e.quote).slice(0, 6);
  return {
    companyName: p.name,
    industryLabel: p.industry,
    archetype: p.archetype,
    products,
    pagesRead: read.ai?.pagesRead ?? [],
    summary: [p.customers && `Khách hàng: ${p.customers}`, p.channels && `Kênh bán: ${p.channels}`, p.location && `Địa điểm: ${p.location}`, ...quotes].filter(Boolean).join('. ').slice(0, 900),
  };
}
