import { aop } from 'librechat-data-provider';
import type { SectionKey } from './elements';
import type { SiteSeed } from './store';
import { ELEMENT_BRIEFS, SECTION_ELEMENTS, briefLines } from './elements';

type ElementId = aop.ElementId;

const AFFECTS = aop.AFFECTS_LINES.join(', ');

function monthsBefore(date: Date, months: number): string {
  const d = new Date(date);
  d.setUTCMonth(d.getUTCMonth() - months);
  return d.toISOString().slice(0, 10);
}

/** Bản ngắn của luật chung: cùng điều bắt buộc, ít chữ hơn nên ít token vào mỗi lượt. */
function leanRules(now: Date): string {
  return `Today is ${now.toISOString().slice(0, 10)}. Fill a Vietnamese company-strategy framework using web search on real pages. Reply with ONE JSON object only, no markdown, no prose.
Shape: {"items":[{"elementId":"A1","status":"sourced","summary":"","asOf":"2025-11","figures":[{"label":"","value":1.5,"unit":"%","period":"Q3/2025","consolidated":false}],"sources":[{"title":"","url":"","page":12,"publishedAt":""}],"basis":[],"affects":[],"entries":[]}]}
Rules: 1. One item per element id asked, no other ids. 2. "sourced" = a fact from a page you opened, its exact URL in "sources" (PDF page as #page=N plus "page"); "inferred" = your reasoning, "basis" lists element ids or URLs, no figures; "missing" = searched, nothing public, say so in "summary", no figures or sources. 3. Never guess or estimate any figure: a number needs a source you opened. 4. "summary": plain Vietnamese for a business owner, 1 to 3 sentences, name the period, no jargon (TOGAF, ADR, ROI, KPI, OKR, SWOT), no emoji. 5. Money in "tỷ đồng" (keep decimals), people "người", ratios "%", rates "VND/USD"; "period" is "2024", "Q3/2025" or "11/2025"; a range is "low" and "high" without "value"; a group uses consolidated figures with "consolidated": true. 6. "asOf" = date of the newest fact (YYYY-MM-DD, YYYY-MM or YYYY). 7. "affects" only from: ${AFFECTS}; omit when none. 8. Prefer official statistics, central bank, ministries, audited statements and annual reports, stock-exchange filings, the company site.`;
}

/** Luật chung cho mọi lượt tìm: hình dạng JSON, nguồn, số liệu, giọng chữ. */
function rules(now: Date, lean = false): string {
  if (lean) return leanRules(now);
  return `Today is ${now.toISOString().slice(0, 10)}. You are a research analyst filling a Vietnamese company-strategy framework. Use web search and open the real pages. Reply with ONE JSON object and nothing else (no markdown fence, no prose).

Shape: {"items":[{"elementId":"A1","status":"sourced","summary":"...","asOf":"2025-11","figures":[{"label":"...","value":1.5,"unit":"%","period":"Q3/2025","consolidated":false}],"sources":[{"title":"...","url":"https://...","page":12,"publishedAt":"2025-11"}],"basis":[],"affects":["finance.interest"],"entries":[]}]}

Rules:
1. Return exactly one item for each element id asked, no other ids.
2. status "sourced": a fact you read on a page you opened; "sources" lists the exact URL of that page (keep "#page=N" for a PDF page and set "page"). status "inferred": your own reasoning from other facts; "basis" lists the element ids or URLs it rests on; give no figures. status "missing": you searched and found nothing public; say so plainly in "summary"; no figures, no sources.
3. NEVER guess. NEVER estimate staff, revenue, profit or any other figure from industry averages or from the size of the company. A number needs a source you opened.
4. "summary" is plain Vietnamese for a business owner, 1 to 3 sentences, with no jargon (no TOGAF, ADR, ROI, KPI, OKR, SWOT) and no emoji. Name the period or date of the fact in it.
5. "figures": money in unit "tỷ đồng" (1 tỷ = 1.000.000.000 đồng; convert carefully and keep decimals, for example 138855.1); people in "người"; ratios in "%"; exchange rates as "VND/USD". "period" is "2024", "Q3/2025" or "11/2025": the period the figure describes. A range stays as "low" and "high" and never also gets "value". For a group of companies use consolidated (hợp nhất) figures, set "consolidated": true and say so in "summary".
6. "asOf" is the date of the newest fact in the item (YYYY-MM-DD, YYYY-MM or YYYY). "publishedAt" is when the source was published.
7. "affects": which lines of the company's plan the element touches, only from: ${AFFECTS}. Leave it out when the element does not touch the company.
8. Prefer primary sources: official statistics, central bank, ministries, the government gazette, audited financial statements and annual reports (PDF), stock-exchange filings, the company's own site.`;
}

function seedBlock(seed: SiteSeed | undefined, host: string, text: string | undefined): string {
  const lines = [`Company website: ${host}`];
  if (seed) {
    lines.push(`Company name on the site: ${seed.companyName}`);
    if (seed.industryLabel) lines.push(`What the site says it does: ${seed.industryLabel}`);
    if (seed.products.length) lines.push(`Products on the site: ${seed.products.join(', ')}`);
    if (seed.summary) lines.push(`Site summary: ${seed.summary}`);
  }
  if (text) lines.push(`The owner wrote: ${text.slice(0, 1500)}`);
  return lines.join('\n');
}

export function macroPrompt(now: Date, ids: readonly ElementId[] = SECTION_ELEMENTS.macro, lean = false): string {
  const since = monthsBefore(now, 6);
  return `${rules(now, lean)}

SECTION: general Vietnam macro picture. It does not depend on any one company, so do not tailor it to an industry.
Cite recent official sources only: Cục Thống kê (gso.gov.vn), Ngân hàng Nhà nước (sbv.gov.vn), Bộ Tài chính, Tổng cục Hải quan, Bộ Công Thương, Cổng thông tin Chính phủ (chinhphu.vn), World Bank, IMF. Every item names its date in "asOf" and in "summary". Use data published on or after ${since}; if only older data exists, say so in the summary and give its real date.
Elements:
${briefLines(ids)}`;
}

export function industryPrompt(now: Date, industryLabel: string, archetype: aop.ArchetypeId, ids: readonly ElementId[] = SECTION_ELEMENTS.industry, lean = false): string {
  return `${rules(now, lean)}

SECTION: the industry factors for the Vietnamese industry "${industryLabel}" (model type ${archetype}). Use the common template only: answer the elements below, add no extra industry-specific questions. Research Vietnam and the markets this industry sells to. Do not write about any single company.
For B4 read the quarterly reports of listed companies in this industry. For B10 return "entries" of kind "competitor": {"kind":"competitor","name":"","website":"","revenue":"138.855 tỷ đồng năm 2024","share":"","difference":"","url":""}, 3 to 7 of them; for a listed competitor take revenue from its financial statements. For B19 put in "figures" the median or range of gross margin (%), inventory days, receivable days, revenue per person and debt to equity of listed peers, from their financial statements, and name the peers in "summary".
Elements:
${briefLines(ids)}`;
}

export function companyPrompt(now: Date, host: string, seed: SiteSeed | undefined, text: string | undefined, ids: readonly ElementId[] = SECTION_ELEMENTS.company, lean = false): string {
  return `${rules(now, lean)}

SECTION: the company itself.
${seedBlock(seed, host, text)}

Find who this company is from its website and the web: the annual report (báo cáo thường niên), audited financial statements (báo cáo tài chính), shareholder-meeting resolutions, stock-exchange filings.
- If the company or its group is listed, take every figure from its annual report or financial statements, the newest year and the two before. A group uses consolidated (hợp nhất) figures; say so and set "consolidated": true. Segments come from the segment note: C5 gets one "entries" item of kind "segment" per segment: {"kind":"segment","name":"","revenue":"... tỷ đồng năm 2024","share":"..%"}. Give the page of the report in "sources".
- If the company is private and nothing public exists, C3 and C6 (and anything else not public) are "missing" and the summary says plainly that no public financial statements or staff count were found. Do not estimate staff or revenue from the industry or the size of the site.
- A staff count from the company's own site is allowed only when the site states one; keep "130+" as 130 and say it is a floor.
Also add a top-level key "company": {"name":"full legal name or brand","industryLabel":"what it does, at most 8 Vietnamese words","archetype":"manufacturing_b2b|trade_retail|service_education|project_agency|saas","vsic":"VSIC code if you found one, else empty","listed":true or false (true when the company or its parent group is listed on HOSE, HNX or UPCoM),"ticker":"stock code if listed, else empty"} next to "items".
Elements:
${briefLines(ids)}`;
}

export function regulationPrompt(now: Date, host: string, seed: SiteSeed | undefined, industryLabel: string, ids: readonly ElementId[] = SECTION_ELEMENTS.regulation, lean = false): string {
  return `${rules(now, lean)}

SECTION: regulation, risk and public constraints for this company.
${seedBlock(seed, host, undefined)}
Industry: ${industryLabel || 'find it from the company'}.

- B14, B15, B18: "entries" of kind "regulation": {"kind":"regulation","number":"68/2024/QH15","year":2024,"effect":"one sentence on what it does to this company","url":"https://..."}; every entry gives its số hiệu and its year, at least 3 for B14 if they exist. Prefer the government gazette and ministry sites.
- A15 and A16: only the part that matters to this company (carbon border tax on its exports, new laws in force next year that touch its business). Write the company-specific part only; the general picture is filled elsewhere.
- G4: at least 5 risks and opportunities, "entries" of kind "risk": {"kind":"risk","title":"","why":"","likelihood":"low|medium|high","impact":"low|medium|high","polarity":"risk|opportunity","url":"https://..."}. Every one has a URL you opened. Include trade defence, input prices, exchange rate, legal cases, supply, demand.
- D6, D8, E1, E2, E4, E5, E7: only what is public (financial-statement notes, annual report): customer or supplier concentration, hedging, credit lines and collateral, capacity, licences, seasonality, loan covenants and dividend commitments. If it is not public the item is "missing".
Elements:
${briefLines(ids)}`;
}

/** Tóm tắt gọn các dòng đã có để đưa vào lượt tổng hợp. */
export function digestItems(items: readonly aop.DossierItem[]): string {
  return items
    .filter((i) => i.status !== 'missing')
    .map((i) => {
      const figs = (i.figures ?? [])
        .slice(0, 6)
        .map((f) => `${f.label}: ${f.value ?? `${f.low}-${f.high}`} ${f.unit} (${f.period}${f.consolidated ? ', hợp nhất' : ''})`)
        .join('; ');
      const ents = (i.entries ?? [])
        .slice(0, 8)
        .map((e) => (e.kind === 'competitor' ? e.name : e.kind === 'regulation' ? e.number : e.kind === 'risk' ? e.title : e.kind === 'segment' ? e.name : ''))
        .filter(Boolean)
        .join(', ');
      return `${i.elementId} ${ELEMENT_BRIEFS[i.elementId].name} [${i.status}${i.asOf ? ` ${i.asOf}` : ''}]: ${i.summary}${figs ? ` | ${figs}` : ''}${ents ? ` | ${ents}` : ''}`;
    })
    .join('\n');
}

export function synthesisPrompt(now: Date, host: string, seed: SiteSeed | undefined, digest: string, lean = false): string {
  return `${rules(now, lean)}

SECTION: synthesis. Use the findings below as your main input; web search is allowed only to check recent news.
${seedBlock(seed, host, undefined)}

FINDINGS SO FAR:
${digest}

Write these elements:
- F1: a vision draft for 3 to 5 years, built from what the company has published and the findings. status "inferred", "basis" lists the element ids it rests on. It is a draft the owner will edit.
- F4: 2 to 3 strategic directions. "entries" of kind "option", exactly 3 per direction: option "0" (keep as is), "A", "B": {"kind":"option","direction":"","option":"A","summary":"","scoreAgainstD1":"how it serves the number-1 objective in D1","gains":[],"giveUps":[],"constraintChecks":[{"elementId":"E2","verdict":"ok|exceeds|unknown","note":""}]}. Check each option against the constraints E1, E2, E4, E5 by element id; use "unknown" when the findings do not say. status "inferred".
- F12: M&A news: acquisitions, mergers, spin-offs or disposals by this company or its peers in the last 12 months; "sourced" with URLs, else "missing".
- G5: up to 5 principles an owner could check, written as one numbered list inside "summary". "inferred".
- G7: review triggers (when the plan must be reviewed), written as a list in "summary". State each one relative to a current value that appears in the findings above, for example "lãi vay vượt mức hiện tại 7,5% (A3)". Never invent a number: every number you write must already appear in the findings.
- D1: your suggestion for the owner's number-1 objective, one of: tăng doanh thu, giữ biên lãi, giữ tiền mặt, đúng luật, khách hài lòng. status "inferred", "basis" lists the element ids, and the summary starts with "Gợi ý:" and gives the reason.
- B11: how this company compares with the competitors of B10: where stronger, where weaker. "inferred" with "basis".
Elements:
${briefLines(SECTION_ELEMENTS.synthesis)}`;
}

export const SECTION_LABELS: Readonly<Record<SectionKey, string>> = {
  macro: 'Đang tìm số liệu kinh tế vĩ mô của Việt Nam',
  industry: 'Đang tìm tình hình ngành và đối thủ',
  company: 'Đang đọc báo cáo tài chính và báo cáo thường niên của công ty',
  regulation: 'Đang tìm quy định, rủi ro và ràng buộc',
  synthesis: 'Đang soạn tầm nhìn, hướng đi và điểm xem lại',
};
