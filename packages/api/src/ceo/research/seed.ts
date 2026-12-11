import type { CeoAiDeps } from '../ai/types';
import type { PageReader } from './sources';
import type { OwnReader } from './site';
import type { SiteSeed } from './store';
import { findBlockedUrlHost, inspectPublicWebsiteForIntake } from '../onboard';
import { readOwnSite } from './site';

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

/** Bộ đọc website riêng của công ty không qua mô hình: dùng bộ tải trang của động cơ (chặn địa chỉ nội bộ, theo chuyển hướng, chỉ nhận HTML) và bộ đọc PDF cho báo cáo. */
export function readOwnPages(readPages?: PageReader): OwnReader {
  return (url, options) => readOwnSite(url, { fetchImpl: globalThis.fetch, blockedHost: (u) => findBlockedUrlHost(u) }, { ...options, readPages: options.readPages ?? readPages });
}
