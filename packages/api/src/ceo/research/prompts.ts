import { aop } from 'librechat-data-provider';
import type { RejectRule, Rejection } from './normalize';
import type { SectionKey } from './elements';
import type { SiteSeed } from './store';
import { ELEMENT_BRIEFS, SECTION_ELEMENTS, briefLines } from './elements';
import { newestAnnualYear } from './notes';
import { cadenceFloors } from './cadence';

type ElementId = aop.ElementId;

const AFFECTS = aop.AFFECTS_LINES.join(', ');

/** Bản ngắn của luật chung: cùng điều bắt buộc, ít chữ hơn nên ít token vào mỗi lượt. */
function leanRules(now: Date): string {
  return `Today is ${now.toISOString().slice(0, 10)}. Fill a Vietnamese company-strategy framework using web search on real pages. Reply with ONE JSON object only, no markdown, no prose.
Shape: {"items":[{"elementId":"A1","status":"sourced","summary":"","asOf":"2025-11","figures":[{"label":"","key":"cash","value":1.5,"unit":"%","period":"Q3/2025","consolidated":false}],"sources":[{"title":"","url":"","page":12,"publishedAt":""}],"basis":[],"affects":[],"entries":[]}]}
Rules: 1. One item per element id asked, no other ids. 2. "sourced" = a fact from a page you opened, its exact URL in "sources" (PDF page as #page=N plus "page"); "inferred" = your reasoning, "basis" lists element ids or URLs, no figures; "missing" = searched, nothing public, say so in "summary", no figures or sources. 3. Never guess or estimate any figure: a number needs a source you opened. 4. "summary": plain Vietnamese for a business owner, 1 to 3 sentences, name the period, no jargon (TOGAF, ADR, ROI, KPI, OKR, SWOT), no emoji. 5. Money in "tỷ đồng" (keep decimals), people "người", ratios "%", rates "VND/USD"; "period" is "2024", "Q3/2025" or "11/2025"; a range is "low" and "high" without "value"; a group uses consolidated figures with "consolidated": true. Every figure keeps every digit the source prints, never rounded: put the source's own wording in "shown" ("83,55%", "gần 84%"); when one source rounds ("gần 84%") and another prints the exact figure ("83,55%"), give the exact one. A rate or a change says what it is measured against in "span": "yoy" (same period last year), "ytd" (from the start of the year to a date: the date goes in the label and the period, "20/11/2026"), "year" (a full year) or "point" (at one date); a rate for one span is never used for another. A percentage that is a share (a region, a channel, a product line) says what it is a share of in "of" ("doanh thu thuần năm 2025") and carries its own period. "how" is "published" when the source prints the figure and "computed" when it is calculated from other figures. 6. "asOf" = date of the newest fact (YYYY-MM-DD, YYYY-MM or YYYY). 7. "affects" only from: ${AFFECTS}; omit when none. 8. Source order: the company's own site first (its annual-report and financial-statement PDFs), then the exchange (HOSE, HNX, UPCoM) and official bodies, then mirrors (simplize, fiingroup, fpts, vietstock) only when the official file is not found; if the same PDF is on the company site, cite that one. 9. A source older than 2 years does not show current practice: name its date in "summary" and use "inferred" or "missing"; an old fact (a share, an export figure, a staff count, an old meeting article) is kept in "summary" with its year as "Năm <year>: ..., cần anh/chị xác nhận còn đúng không", never as the current state. "key" is optional: only "cash" or "term_deposits", only where an element asks for it.`;
}

/** Luật chung cho mọi lượt tìm: hình dạng JSON, nguồn, số liệu, giọng chữ. */
function rules(now: Date, lean = false): string {
  if (lean) return leanRules(now);
  return `Today is ${now.toISOString().slice(0, 10)}. You are a research analyst filling a Vietnamese company-strategy framework. Use web search and open the real pages. Reply with ONE JSON object and nothing else (no markdown fence, no prose).

Shape: {"items":[{"elementId":"A1","status":"sourced","summary":"...","asOf":"2025-11","figures":[{"label":"...","key":"cash","value":1.5,"unit":"%","period":"Q3/2025","consolidated":false}],"sources":[{"title":"...","url":"https://...","page":12,"publishedAt":"2025-11"}],"basis":[],"affects":["finance.interest"],"entries":[]}]}

Rules:
1. Return exactly one item for each element id asked, no other ids.
2. status "sourced": a fact you read on a page you opened; "sources" lists the exact URL of that page (keep "#page=N" for a PDF page and set "page"). status "inferred": your own reasoning from other facts; "basis" lists the element ids or URLs it rests on; give no figures. status "missing": you searched and found nothing public; say so plainly in "summary"; no figures, no sources.
3. NEVER guess. NEVER estimate staff, revenue, profit or any other figure from industry averages or from the size of the company. A number needs a source you opened.
4. "summary" is plain Vietnamese for a business owner, 1 to 3 sentences, with no jargon (no TOGAF, ADR, ROI, KPI, OKR, SWOT) and no emoji. Name the period or date of the fact in it.
5. "figures": a total of a company, an industry or the economy in unit "tỷ đồng" (1 tỷ = 1.000.000.000 đồng; convert carefully and keep decimals, for example 138855.1); an amount per person or per item (a wage or minimum wage, income per worker or per head, a price per item, the gold price per chỉ, the cost of one store or one seat) keeps its natural unit as the source prints it, "triệu đồng" or "đồng" with "/tháng", "/người", "/chỉ" or "/kg" where it applies (5,31 triệu đồng/tháng, never 5.31 tỷ đồng and never 0.00531 tỷ đồng); people in "người"; ratios in "%"; exchange rates as "VND/USD". "period" is "2024", "Q3/2025" or "11/2025": the period the figure describes. A range stays as "low" and "high" and never also gets "value". For a group of companies use consolidated (hợp nhất) figures, set "consolidated": true and say so in "summary". Every figure keeps every digit the source prints, never rounded: put the source's own wording in "shown" ("83,55%", "gần 84%"); when one source rounds ("gần 84%") and another prints the exact figure ("83,55%"), give the exact one. A rate or a change says what it is measured against in "span": "yoy" (same period last year), "ytd" (from the start of the year to a date: the date goes in the label and the period, "20/11/2026"), "year" (a full year) or "point" (at one date); a rate for one span is never used for another. A percentage that is a share (a region, a channel, a product line) says what it is a share of in "of" ("doanh thu thuần năm 2025") and carries its own period. "how" is "published" when the source prints the figure and "computed" when it is calculated from other figures.
6. "asOf" is the date of the newest fact in the item (YYYY-MM-DD, YYYY-MM or YYYY). "publishedAt" is when the source was published.
7. "affects": which lines of the company's plan the element touches, only from: ${AFFECTS}. Leave it out when the element does not touch the company.
8. Source order: the company's own site first (its annual-report and financial-statement PDFs); then the stock exchange (HOSE, HNX, UPCoM) and official bodies (statistics office, central bank, ministries, the government gazette); mirrors such as simplize, fiingroup, fpts or vietstock only when the official file cannot be found. If the same PDF is on the company's own site, cite that one, not a copy.
9. A source older than 2 years cannot show what the company does today. If the newest page you found is older than 2 years, name its date in "summary" and set status "inferred" (basis = that URL) or "missing"; never "sourced". The old fact is not thrown away: keep it in "summary" with its year, written "Năm <year>: ..., cần anh/chị xác nhận còn đúng không", never as the current state and never as a figure of the current period (a share of 2003 is a fact of 2003).
10. "key" on a figure is optional: only "cash" or "term_deposits", only where an element below asks for it.`;
}

function seedBlock(seed: SiteSeed | undefined, host: string, text: string | undefined): string {
  const lines = [`Company website: ${host}`];
  if (seed) {
    lines.push(`Company name on the site: ${seed.companyName}`);
    if (seed.industryLabel) lines.push(`What the site says it does: ${seed.industryLabel}`);
    if (seed.products.length) lines.push(`Products on the site: ${seed.products.join(', ')}`);
    if (seed.summary) lines.push(`Site summary: ${seed.summary}`);
  }
  if (text) lines.push(`The owner wrote: ${aop.truncateWithMarker(text, 1500)}`);
  return lines.join('\n');
}

export function macroPrompt(now: Date, ids: readonly ElementId[] = SECTION_ELEMENTS.macro, lean = false): string {
  const floor = cadenceFloors(now);
  return `${rules(now, lean)}

SECTION: general Vietnam macro picture. It does not depend on any one company, so do not tailor it to an industry.
Cite recent official sources only: Cục Thống kê (gso.gov.vn), Ngân hàng Nhà nước (sbv.gov.vn), Bộ Tài chính, Tổng cục Hải quan, Bộ Công Thương, Cổng thông tin Chính phủ (chinhphu.vn), World Bank, IMF. Every item names its date in "asOf" and in "summary". Give the newest period each series has published: a monthly series (consumer prices, retail sales, credit, trade, fuel prices, the exchange rate) must reach a month ending on or after ${floor.month}; a quarterly series (GDP) a quarter ending on or after ${floor.quarter}; a yearly series a year ending on or after ${floor.year}. Each figure carries its own "period" ("11/2026", "Q3/2026" or "2026"). If the official source has nothing newer, say so in the summary and give the real date of the newest data.
${macroRules(ids, now)}Elements:
${briefLines(ids)}`;
}

const MONTHLY_ELEMENTS: readonly ElementId[] = ['A1', 'A2', 'A5', 'A7', 'A8'];
const FORECAST_ELEMENTS: readonly ElementId[] = ['A1', 'A2', 'A3', 'A4', 'A8'];
const POLICY_ELEMENTS: readonly ElementId[] = ['A3', 'A8', 'A9', 'A10', 'A11'];

/** Ba luật của lượt vĩ mô, mỗi luật chỉ đi cùng lát có mục nó nói tới: số mới nhất theo chuỗi, dự báo mới nhất của cùng tổ chức, thay đổi đã ban hành sắp có hiệu lực. */
function macroRules(ids: readonly ElementId[], now: Date): string {
  const today = now.toISOString().slice(0, 10);
  const lines = [
    pick(ids, MONTHLY_ELEMENTS, `- Latest release of each series: for a monthly series (consumer prices, trade, retail sales, industrial output, public investment, FDI) find the newest month already released before ${today}; the statistics office publishes the previous month in its monthly press release, so read that release and do not stop at an older month that a news article repeats. Give TWO figures together, each with its own label and period: the single month (label "Tháng 11/2026 ...", period "11/2026") and the total from the start of the year up to that month (label "Cộng dồn 11 tháng đầu năm 2026 ...", period "11/2026"; for consumer prices the average of those months). A total is never written as one month, and one month is never written as the year to date. A quarterly series gives the newest quarter and, when published, the figure from the start of the year.`),
    pick(ids, FORECAST_ELEMENTS, `- A forecast (growth, inflation, exchange rate, trade) comes from the newest release of the institution that makes it (Government, State Bank, IMF, World Bank, ADB); name the institution and the date of that release in "summary". A news article that quotes an older release of the same institution loses to the institution's own newer release.`),
    pick(ids, POLICY_ELEMENTS, `- Coming changes: for a rule element (tax, minimum wage, tariff, interest-rate ceiling, any other rule) state the level in force today AND every act already issued that takes effect later: search the government gazette and the ministries for decrees, circulars and resolutions issued in the last 12 months whose effective date is after ${today}. Name the act number, its issue date and its effective date ("Nghị định số .../20..., ban hành ngày ..., có hiệu lực từ ...") and the level it brings. If you searched and found none, say that.`),
  ].filter(Boolean);
  return lines.length ? lines.join(String.fromCharCode(10)) + String.fromCharCode(10) : '';
}
export function industryPrompt(
  now: Date,
  industryLabel: string,
  archetype: aop.ArchetypeId,
  ids: readonly ElementId[] = SECTION_ELEMENTS.industry,
  lean = false,
  rival?: string,
): string {
  return `${rules(now, lean)}

SECTION: the industry factors for the Vietnamese industry "${industryLabel}" (model type ${archetype}). Use the common template only: answer the elements below, add no extra industry-specific questions. Research Vietnam and the markets this industry sells to. Do not write about any single company. The national macro picture is researched once a week and shared by every company, so do not repeat it here: give only this industry's angle.
For B4 read the quarterly reports of listed companies in this industry. For B10 return "entries" of kind "competitor": {"kind":"competitor","name":"","website":"","revenue":"138.855 tỷ đồng năm 2024","share":"","difference":"","url":""}, 5 to 7 of the largest players of this industry in Vietnam, the leader included, as if you were writing for a newcomer who knows none of them. Choose them by one fixed rule so that two runs give the same list: first the listed companies of this industry in Vietnam by revenue of the newest full year, largest first; then the unlisted ones that an industry report or the company's own site names as rivals; at equal revenue the name in alphabetical order. For a listed one take revenue from its financial statements. For each listed competitor also put in "figures" its statement lines of its newest full year, all four of the same year, in tỷ đồng, labelled "<Name>: Doanh thu thuần", "<Name>: Giá vốn hàng bán", "<Name>: Hàng tồn kho", "<Name>: Phải thu khách hàng"; never write days of stock or days of receivables for a company yourself, the code computes them from these lines. "share" is the market share or the rank (nationwide and by region) as stated by an industry report, an association or a securities-company analysis, with that report as the source ("url"); take the share from the newest dated source and write its year in the text (for example "khoảng 28% năm 2024"), never the oldest one found; if no report states it write "chưa công bố" and never compute a share yourself from revenues of different scopes. Include the subsidiaries or product arms of larger groups when they are a main player in this industry. For B19 put in "figures" the median or range of gross margin (%), inventory days, receivable days, revenue per person and debt to equity of listed peers, from their financial statements, and name the peers in "summary".
${pick(ids, ['B2', 'B5', 'B8'], `B2 names the demand series this industry follows (which national series of consumption, construction, trade or credit), with its newest month and the total from the start of the year; B5 the input prices; B8 the tariff or anti-dumping duty on this industry's products, with the act number and its effective date when one is issued but not yet in force.\n`)}${rival ? `The company being studied is "${rival}". For B10 list the competitors of that company, never the company itself: name at least 3 and up to 7 direct competitors, each with its own page as "website"; choose by the same fixed rule (listed ones by revenue of the newest full year, largest first, then the unlisted ones named as rivals) and give each listed one its four statement lines in "figures" as described for B10. If an industry report states this company's own rank or share, add one sentence in "summary" starting "Vị trí của công ty trong ngành:".
` : ''}Elements:
${briefLines(ids)}`;
}

/** Một dòng hướng dẫn chỉ đi cùng lát có mục nó nói tới: lát nào chỉ nhận phần của mình, đỡ tốn chữ. */
function pick(ids: readonly ElementId[], wanted: readonly ElementId[], line: string): string {
  return wanted.some((id) => ids.includes(id)) ? line : '';
}

/**
 * Công ty chưa niêm yết (hay chưa biết): các nguồn công khai riêng của loại này, đúng thứ tự, theo yếu tố mà lát đang hỏi.
 * Mỗi nguồn thường chỉ cho một phần; phần còn thiếu ở C6, E1, D4 là câu hỏi cho chủ, không bao giờ là số đoán.
 */
function unlistedSources(ids: readonly ElementId[]): string {
  return [
    pick(ids, ['C1', 'C2', 'C13', 'F12'], `- Registered company (no annual report): the business registration data (dangkykinhdoanh.gov.vn, masothue.com, the national business registry) gives C1 and C2 (legal name, tax code, founding year, charter capital, legal representative, members and owners), and a change of legal representative or of capital members is C13 or F12.`),
    pick(ids, ['C6', 'C2', 'C12'], `- Bond issuer: when the company or its parent issued bonds, the disclosures on the corporate bond market of HNX (hnx.vn) carry audited statements, debt, loan terms, security and the use of the proceeds: read them for C6, C2 and C12.`),
    pick(ids, ['C3', 'C7', 'C1'], `- Plants: the environmental impact assessment (ĐTM), the environmental permit (giấy phép môi trường) and the investment-policy decision of a provincial people's committee or an industrial zone give capacity, area, investment capital and sometimes staff of a plant: read them for C7 and C3 (plant staff), cite the decision number and date.`),
    pick(ids, ['C1', 'C3', 'C4', 'C5'], `- The company's own site: about, products, dealer or store network, careers. A staff count is taken from it only when the site states one.`),
    pick(ids, ['C3', 'C6', 'C12', 'F1'], `- Leadership interviews: one press article often gives revenue, staff, targets and markets. Take each such figure with the article as the source, say "theo báo <name>, <date of the article>" in "summary", and never treat it as audited.`),
    pick(ids, ['C1', 'C2', 'C3', 'C4', 'C5', 'C7', 'E8', 'F2'], `- Same brand, other domains: when the company site links to another domain of the same brand or owner (a parent group, a brand or product site, an online store, a factory or distribution site), open that domain too, read it as part of this company, cite it and say whose site it is.`),
    `- A source for a private company covers only a part. What stays unfound is "missing" and "summary" says which of these sources you searched; never fill a gap by estimating.`,
  ]
    .filter(Boolean)
    .join(String.fromCharCode(10));
}

/** Việc đọc chính trang của công ty và báo cáo của công ty, cho mọi công ty: trang giới thiệu, hệ thống phân phối, tin mới nhất; quét mọi trang báo cáo; trang không ngày không đặt kỳ cho số. */
function ownSite(ids: readonly ElementId[]): string {
  return [
    pick(ids, ['C1', 'C3', 'C4', 'C5', 'C7', 'C13', 'E2', 'E3', 'E8', 'F2', 'F12'], `- The company's own site, whatever the company is: open (1) the about, vision or company-information page, (2) the page of the store, dealer or distribution system, and (3) the newest news posts, newest first: the posts of at least the last 12 months, up to 10 pages, the ones that carry numbers (factories, investment, capacity, staff, members, brands, stores) first. Cite each page a fact comes from.`),
    pick(ids, ['C3', 'C4', 'C5', 'C7', 'C9', 'C10', 'E2', 'E3', 'E4', 'E8'], `- When you open a company report (annual report, sustainability report), scan every page of it for numbers on these elements (staff, plants, capacity, stores, members, brands, investment, certificates), not only the pages the search words point to.`),
    pick(ids, ['C3', 'C4', 'C5', 'C6', 'C7', 'E2', 'E3', 'E8'], `- A page with no date (a job post, a listing, a directory entry) never sets the period of a figure: write the period of such a figure as "không rõ ngày" and say in "summary" that the page carries no date. When a dated page gives the same measure, the dated page wins.`),
  ]
    .filter(Boolean)
    .join(String.fromCharCode(10));
}

export function companyPrompt(now: Date, host: string, seed: SiteSeed | undefined, text: string | undefined, ids: readonly ElementId[] = SECTION_ELEMENTS.company, lean = false, listed?: boolean, own = ''): string {
  return `${rules(now, lean)}

SECTION: the company itself.
${seedBlock(seed, host, text)}
${own}

Find who this company is from its website and the web: the annual report (báo cáo thường niên), audited financial statements (báo cáo tài chính), shareholder-meeting resolutions, stock-exchange filings.
${listed === false ? '- The company looks private. If its parent group is listed, take the group figures from the group statements, say so, and set "consolidated": true.' : `- If the company or its group is listed, take every figure from its annual report or financial statements, the newest year and the two before, and the newest quarter published (period "Q3/2026" form). A group uses consolidated (hợp nhất) figures; say so and set "consolidated": true. Segments come from the segment note: C5 gets one "entries" item of kind "segment" per segment: {"kind":"segment","name":"","revenue":"... tỷ đồng năm 2024","share":"..%"}. Give the page of the report in "sources".`}
${listed === true ? '' : unlistedSources(ids)}
${listed === true ? '' : pick(ids, ['C3', 'C6'], `- If the company is private and nothing public exists, C3 and C6 (and anything else not public) are "missing" and the summary says plainly that no public financial statements or staff count were found. Do not estimate staff or revenue from the industry or the size of the site.`)}
${pick(ids, ['C3'], `- A staff count from the company's own site is allowed only when the site states one; keep "130+" as 130 and say it is a floor.`)}
${pick(ids, ['C5', 'C6'], `- Take the financial statements from the company's own site (investor or shareholder section) first; use a mirror only when the official file is not there.`)}
${pick(ids, ['C6'], `- The cash in the statements (C6): report TWO separate figures each year. "Tiền và tương đương tiền" (key "cash") and "Tiền gửi có kỳ hạn và đầu tư ngắn hạn giữ đến đáo hạn" held as short-term investments (key "term_deposits"; 0 when none). Never fold the second into the first, and say in "summary" the sum of both as the money the company holds. For each of the 3 years and for the newest quarter also give consolidated revenue, gross profit and profit after tax (negative for a loss), each with its own period.`)}
${pick(ids, ['C5', 'C6', 'C12'], `- Revenue scope: every revenue figure says in its label "thuần" (doanh thu thuần, net of deductions) or "gộp" (before deductions). A plan in a shareholder-meeting resolution (C12) is often stated on gross revenue: say which, and when the statements give the net revenue of the same year give both, so plan and actual are compared like with like. Never write a plain "Doanh thu" label.`)}
${ownSite(ids)}
${pick(ids, ['C5'], `- C5: when the segment note has one segment only, read the management section of the annual report for the split by channel or product line.`)}
${listed === false ? '' : pick(ids, ['C3', 'C5', 'C6', 'C7', 'C9', 'C10', 'C11', 'F2'], `- Annual report: the newest annual report a listed company has published at ${now.toISOString().slice(0, 10)} is the one for ${newestAnnualYear(now)}; open it first and cite it. An older annual report is used only for what the newest one lacks, and then "summary" names that report's year. Never cite an older report for a fact the newest one states.`)}
${pick(ids, ['F2'], `- F2: the mission sentence the company itself publishes (annual report page on mission and vision, or the About page of the site); quote it in "summary", cite that page. If the company publishes none, F2 is "missing".`)}
${pick(ids, ['F12'], `- F12: acquisitions, mergers, spin-offs or disposals by this company or its peers in the last 12 months, "sourced" with URLs, else "missing".`)}
Also add a top-level key "company": {"name":"full legal name or brand","industryLabel":"what it does, at most 8 Vietnamese words","archetype":"manufacturing_b2b|trade_retail|service_education|project_agency|saas","vsic":"VSIC code if you found one, else empty","listed":true or false (true when the company or its parent group is listed on HOSE, HNX or UPCoM),"ticker":"stock code if listed, else empty"} next to "items".
Elements:
${briefLines(ids)}`;
}

export function regulationPrompt(now: Date, host: string, seed: SiteSeed | undefined, industryLabel: string, ids: readonly ElementId[] = SECTION_ELEMENTS.regulation, lean = false, listed?: boolean): string {
  return `${rules(now, lean)}

SECTION: regulation, risk and public constraints for this company.
${seedBlock(seed, host, undefined)}
Industry: ${industryLabel || 'find it from the company'}.

${pick(ids, ['B14', 'B15', 'B18'], `- B14, B15, B18: "entries" of kind "regulation": {"kind":"regulation","number":"68/2024/QH15","year":2024,"effect":"one sentence on what it does to this company","url":"https://..."}; every entry gives its số hiệu and its year, at least 3 for B14 if they exist. Prefer the government gazette and ministry sites.`)}
${pick(ids, ['A15', 'A16'], `- A15 and A16: only the part that matters to this company (carbon border tax on its exports, new laws in force next year that touch its business). Write the company-specific part only; the general picture is filled elsewhere.`)}
${pick(ids, ['G4'], `- G4: at least 5 risks and opportunities, "entries" of kind "risk": {"kind":"risk","title":"","why":"","likelihood":"low|medium|high","impact":"low|medium|high","polarity":"risk|opportunity","mitigation":"one sentence: a way to reduce the risk or capture the opportunity, written as a suggestion","url":"https://..."}. Every one has a URL you opened and a "mitigation". Do not name who holds it: the owner chooses. Include trade defence, input prices, exchange rate, legal cases, supply, demand.`)}
${pick(ids, ['D4', 'D5', 'D6', 'D8', 'E1', 'E2', 'E3', 'E4', 'E5', 'E6', 'E7', 'E8'], `- D4, D5, D6, D8, E1, E2, E4, E5, E6, E7, E3, E8: what is public (financial-statement notes, annual report). D4: total and short-term borrowings and equity from the balance sheet and the borrowings note. D5: the largest customers in the receivables note (a share of receivables, not of revenue). E6: operating-lease and capital commitments, guarantees. E7: each lender with rate, due date and security, dividends declared, shareholder-meeting resolutions. D8: every financial statement has a note on financial risk management (exchange rate, interest rate, commodity price); read it and say what exposure the company states and whether it hedges or leaves it floating; a statement that it uses no hedging instrument is a fact, status "sourced". E8: the largest supplier (the related-party note names one), plants and warehouses, the distribution system the company publishes. E3: the staff count is in C3 and the market wage level in A11; add any hiring or cutting plan the company published. End each of D8, E8 and E3 with a sentence starting "Còn lại cho chủ:" naming what is not public (for example "mức đã khóa tỷ giá thực tế", "thời gian giao hàng thật", "kỹ năng đang thiếu"). If nothing at all is public the item is "missing".`)}
${listed === true ? '' : pick(ids, ['D4', 'D5', 'D6', 'E1', 'E2', 'E3', 'E4', 'E6', 'E7', 'E8'], `- Company that is not listed (it has no annual report): D4, E1, E6, E7 come from the bond-issue disclosures on HNX (hnx.vn: audited statements attached to the issue, loan terms, security, covenants) when the company or its parent issued bonds; E2 and E4 (capacity, plants, permits, waste limits) from the environmental impact assessment or environmental permit and the investment-policy decision; E3 and E8 from the company's own site (careers, dealer network, plants) and from interviews with its leaders in the press ("theo báo <name>, <date>"). If none exists the element is "missing", "summary" names the sources searched, and the owner is asked: never estimate a debt, a commitment or a capacity.`)}
${ownSite(ids)}
${pick(ids, ['E5'], `- E5: only a source from the last 2 years can show current seasons and deadlines; an older annual report is "inferred" with its year named, or "missing".`)}
Elements:
${briefLines(ids)}`;
}

/** Việc phải đọc ở từng mục khi đọc lại báo cáo tài chính đã mở (`same_doc`): mục thuyết minh nào điền yếu tố nào. */
const NOTES_ASKS: Readonly<Partial<Record<ElementId, string>>> = {
  C5: 'segment note and revenue breakdown: one "entries" item of kind "segment" per segment or channel ({"kind":"segment","name":"","revenue":"... tỷ đồng năm 2025","share":"..%"}); when the note has one segment only, read the management report of the annual report for the channel or product split',
  C6: 'consolidated revenue (say "thuần" or "gộp" in the label), gross profit, profit after tax, operating cash flow, inventory, receivables, borrowings, "Tiền và tương đương tiền" (key cash) and "Tiền gửi có kỳ hạn" (key term_deposits) for the 3 latest years AND for the newest quarter published: the quarter column AND the year-to-date column (label starts "Lũy kế") for revenue, gross profit and profit after tax, and the net operating cash flow year to date, each figure with its own period; also the net revenue of each of the last 8 quarters that the quarterly statements show (label "Doanh thu thuần quý", period "Qn/yyyy", the quarter alone, not year to date)',
  E1: 'cash note (restricted cash, deposits pledged), borrowings due within 12 months, the subsequent-events note, and every cash payout approved after the balance date by a board or shareholder resolution (interim dividend, buyback): one figure per payout, label starting "Cổ tức" or "Mua lại cổ phiếu", period = the month of the resolution (for example "10/2026"), amount in tỷ đồng',
  E6: 'operating-lease commitments of the lease note (minimum non-cancellable payments within 1 year, 1 to 5 years, over 5 years, and the total with its date), capital commitments, guarantees, take-or-pay purchase commitments',
  E7: 'borrowings note: each lender (banks, individuals, related parties), amount, interest rate, due date, security; dividends declared; resolutions of the shareholder meetings (private placement, dividend, issue). A figure for each loan: label "Vay <lender>", amount in tỷ đồng, and a separate figure in % for its rate, due date and security in "summary"; every lender listed, none left out; the interim dividend: one figure per share (label "Cổ tức tạm ứng ... đồng/cổ phiếu") and one for its total in tỷ đồng',
  D4: 'total borrowings, short-term borrowings and the part due within 12 months, equity, interest expense, profit before tax and interest',
  D5: 'the receivables note listing large customers, and revenue from related parties; say it is a share of receivables, not of revenue',
  D6: 'related-party note: purchases from and sales to related parties, totalled by counterparty group (the companies of one group are one line), for the year and for the year to date of the newest quarter, and the cost-of-materials total as denominator',
  D8: 'the note on financial risk management and derivative instruments: exchange-rate, interest-rate and commodity exposure and whether the company hedges, yes or no, with the derivative statement of the balance sheet; a statement that it uses no derivative instrument is a fact, status "sourced"',
};

/**
 * Lượt đọc lại báo cáo tài chính đã mở: các yếu tố cùng một tài liệu (phần 3 của tài liệu phương pháp) được đọc một lần.
 * `urls` là các tệp lượt công ty đã trích; `latest` là quý mới nhất đã công bố mà C6 phải có.
 */
export function notesPrompt(now: Date, host: string, urls: readonly string[], ids: readonly ElementId[], latest: string, lean = false, gaps: readonly string[] = []): string {
  const asked = ids.filter((id) => NOTES_ASKS[id]);
  return `${rules(now, lean)}

SECTION: read the financial statements of ${host} again, once, and fill every element below from them.
${urls.length ? `Statements already opened for this company (open them again, then read the notes): ${urls.slice(0, 6).join(' ; ')}` : 'No statement was opened yet: find the newest consolidated statements on the company investor page or on HOSE/HNX.'}
- The newest quarter published is ${latest}. For C6 find the consolidated statements of that quarter (company investor page, HOSE or HNX filings) when they are not in the files above; its figures carry period "${latest}"; a year-to-date figure says "lũy kế" in its label.
${gaps.length ? `- C6 of ${latest} still lacks: ${gaps.join('; ')}. Read the statements of ${latest} for exactly these first.
` : ''}- The newest annual report is the one for ${newestAnnualYear(now)}: cite it first; an older one only for what it lacks, naming its year.
- Read every page of the statements and the notes for the elements below, not only the first pages that match: each note (lenders, related parties, leases, derivatives, segments, dividends) sits on its own page.
- Cite the file and the page where each figure sits ("#page=N", "page"); a figure must be on the page you cite. If the notes are a scanned image with no text, say "bản quét" in "summary".
- If an element is not in these documents, answer status "missing" and write in "summary": "Đã đọc <name of the note> của <title of the document>, không có". Never write the general "chưa tìm được nguồn" for an element whose note you can open.
- Money in tỷ đồng (1 tỷ = 1.000.000.000 đồng; 1 triệu đồng = 0,001 tỷ), keep decimals.
Per element:
${asked.map((id) => `- ${id} ${ELEMENT_BRIEFS[id].name}: ${NOTES_ASKS[id]}`).join(String.fromCharCode(10))}`;
}

/**
 * Lượt tìm thứ hai cho công ty chưa niêm yết khi hơn một phần ba yếu tố còn vắng sau lượt đầu: các nguồn công khai khác ngoài trang công ty.
 * Mỗi nguồn chỉ cho một phần; phần vẫn không có thì để vắng, không đoán.
 */
export function pressPrompt(now: Date, host: string, seed: SiteSeed | undefined, text: string | undefined, ids: readonly ElementId[], lean = false, own = ''): string {
  return `${rules(now, lean)}

SECTION: second search for a private company. The first search left many of the elements below without a public fact; search again in places that are not the company's own pages.
${seedBlock(seed, host, text)}
${own}

Search these, each with the company name, the brand name and the names of its leaders:
- Press interviews and articles about the company and its leaders (báo chí, phỏng vấn lãnh đạo): staff, revenue, plants, capacity, stores, markets, targets, loans, investment. Take each figure with the article as the source and say "theo báo <name>, <date of the article>" in "summary"; it is not audited.
- Trade fairs and exhibitions (hội chợ, triển lãm, danh sách doanh nghiệp tham gia): products, markets, certificates, capacity.
- Export and import records (customs data, export directories, buyer lists, trade promotion agencies): markets, buyers, volumes.
- Job posts (tin tuyển dụng): the number of staff, the departments, the plants. A job post has no date: its figures get the period "không rõ ngày", never a year.
- The business registry (dangkykinhdoanh.gov.vn, masothue.com): legal name, capital, legal representative, branches, owners.
- Bond-issue and loan disclosures (hnx.vn, press on bank loans): debt, loan terms, security, due dates.
- Do not repeat what the elements below already say about what was searched: look in other places. Never estimate a figure; an element still without a public fact stays "missing" and "summary" lists the places you searched.
Elements:
${briefLines(ids)}`;
}

/** Tóm tắt gọn các dòng đã có để đưa vào lượt tổng hợp. */
/** C6 và C12 mang số của ba năm, quý mới nhất và kế hoạch: cần nhiều chỗ hơn các mục khác. */
const FIGURE_ROOM: Readonly<Partial<Record<ElementId, number>>> = { C6: 18, C12: 12, C8: 8 };

export function digestItems(items: readonly aop.DossierItem[]): string {
  return items
    .filter((i) => i.status !== 'missing')
    .map((i) => {
      const figs = (i.figures ?? [])
        .slice(0, FIGURE_ROOM[i.elementId] ?? 6)
        .map((f) => `${f.label}: ${f.value ?? `${f.low}-${f.high}`} ${f.unit} (${f.period}${f.consolidated ? ', hợp nhất' : ''})`)
        .join('; ');
      const ents = (i.entries ?? [])
        .slice(0, 8)
        .map((e) => (e.kind === 'competitor' ? `${e.name}${e.share ? ` (${e.share.slice(0, 80)})` : ''}` : e.kind === 'regulation' ? e.number : e.kind === 'risk' ? e.title : e.kind === 'segment' ? e.name : ''))
        .filter(Boolean)
        .join(', ');
      return `${i.elementId} ${ELEMENT_BRIEFS[i.elementId].name} [${i.status}${i.asOf ? ` ${i.asOf}` : ''}]: ${i.summary}${figs ? ` | ${figs}` : ''}${ents ? ` | ${ents}` : ''}`;
    })
    .join('\n');
}

/** Câu trả lời của chủ cho các loại hướng đi đang chờ số: đưa vào FINDINGS như số chủ nói. */
export function ownerDigest(answers: readonly aop.OwnerKindAnswer[] | undefined): string {
  if (!answers?.length) return '';
  return `OWNER ANSWERS (figures the owner stated; they are facts for the stake of that kind):\n${answers.map((a) => `- ${aop.DIRECTION_KIND_LABELS[a.directionKind]} (${a.directionKind}): ${a.answer}`).join('\n')}`;
}

const KIND_COUNT = aop.DIRECTION_KINDS.length;
const DIRECTION_KINDS_TEXT = aop.DIRECTION_KINDS.map((k) => `"${k}" (${aop.DIRECTION_KIND_LABELS[k].toLowerCase()})`).join(', ');

const F4_KINDS = `- F4: 2 to 3 strategic directions, where the company goes in 3 to 5 years. The owner wants a practical adviser, not safe small ideas. Work in this order.
  (1) Read the scale of the company from FINDINGS: revenue, cash and deposits, debt, capacity, position in the market and the share of the leader. Compare like with like: a plan revenue (C12) and an actual revenue (C6) are compared only when both are net (thuần) or both gross (gộp); when FINDINGS says they differ, do not compute progress against the plan. Read D1 in FINDINGS (the number-1 objective) and the company's own plan and latest year (C12, C6): every direction must serve D1. When the plan or the latest year is a loss, or D1 is to hold cash, a direction that needs new capital (a new shop, plant, equipment, stock, a purchase) is kept only if its cost is in FINDINGS and fits under the cash ceiling of E1; prefer the kinds that release or protect cash.
  (2) STEP ONE, before you choose anything: write the stake for ALL ${KIND_COUNT} kinds, one by one: ${DIRECTION_KINDS_TEXT}. The stake is the part of the company that THIS kind moves, as a number from FINDINGS. The company's total revenue and its total cash are NOT stakes: every kind touches them, so they only serve as the base of an arithmetic step. A whole-economy total (public investment of the country, GDP, national credit, a national budget) is context only. Per kind:
  - "streamline" (Tinh gọn): the cost line it cuts, for example cost of goods = revenue - gross profit from C6 (write it as "giá vốn <năm> = <doanh thu> - <lãi gộp> = <kết quả> tỷ, mỗi 1% là <kết quả chia 100> tỷ", the first two numbers copied from C6, both from the latest year in FINDINGS, never an older year when a newer one is there); never total revenue. When the plan or the latest year is a loss, or D1 is to hold cash, judge it on the item that drives the loss (name it, with its figure from FINDINGS) and on the days of stock (C8): cash tied in stock = cost of goods x days / 365, not only on the cost of goods. The code writes this arithmetic itself when C6 has the year; you still write the kind's reason.
  - "product" (Mở rộng sản phẩm): the market of that product (tonnage of the industry times the product's share of demand, for example B1 and B13) or the company's own sales of that segment.
  - "region" (Vùng mới): the share gap to the leader in that region, or the regional market.
  - "acquire" (Mua lại): what would be bought (revenue, capacity or market of a named kind of target from FINDINGS). Cash is the means, not the stake: it may stand next to the stake, never alone.
  - "defend" (Xử lý rủi ro lớn nhất): the single biggest SOURCED threat to the cash or the survival of the company, taken from FINDINGS (the size of a provision or a recall, a loss in the plan, a debt falling due, the loss of a key customer, a licence at risk, the cash tied in stock). The stake is the size of that threat in the company's own figures (for example the provision amount, the loss of the plan, the debt due), at the scale of the company, never a whole-economy figure and never total revenue or total cash. Options: "0" keeps the current policy; A and B are the two ways to remove or shrink the threat (for example change the terms of a buyback or exchange for new sales, or cut the days of stock and state the cash freed from the figures), judged at full commitment against the ceiling of E1.
  - "export", "direct", "alliance", "green": the sales, the market or the cost line that kind touches.
  A derived figure is allowed when the line writes the arithmetic from figures copied exactly from FINDINGS (a - b, a x b, a x 1%); the code checks that every input is a figure in FINDINGS. Where FINDINGS give no such figure for a kind, write that the evidence is missing (say what) and that kind has no stake. A missing detail (no named target, no price) is not by itself a reason to drop a kind whose stake is large: its options 0, A, B become the first steps (screen candidates, set a budget against the cash in E1).
  (3) STEP TWO, only after all ${KIND_COUNT} stakes are written: keep the 2 or 3 kinds with the biggest company-scale stake. If the plan or the latest year of the company is a loss, or D1 is to hold cash, or a risk of G4 is sourced at more than 10% of revenue or profit, judge "defend" FIRST: it is kept unless its line says why the threat is already handled (with the figure). It counts in the 2 or 3 kept kinds. Under the same conditions "streamline" is kept too, judged on the item that drives the loss and on the days of stock, unless its line shows there is no such item and no stock to free; the code keeps both ahead of the other kinds and drops the lowest-ranked kind when three are already kept. Order "kindsConsidered" by that stake, biggest first. Do not keep a kind whose stake is a small fraction of revenue or cash while a kind with real evidence and a bigger stake is available.
  (4) "kindsConsidered": all ${KIND_COUNT} kinds in that order (a kind you leave out is shown to the owner as "Chưa xét lần này"), each {"directionKind":"region","kept":true,"line":"...","basis":["B10","C7"]}. For a kept kind, "line" is "vì sao chọn": the stake of STEP ONE (at least one figure for the part this kind moves, not total revenue or total cash alone, the same digits as in FINDINGS, or a derived figure written with its arithmetic; use the newest full year that FINDINGS give, never an older year when a newer one is there) followed by one sentence that starts with "Phục vụ mục tiêu số 1" and says in terms of D1 how this direction serves it. Write numbers the Vietnamese way with at most 2 decimals (5.509,6; 380.000 tấn), never raw digits such as 5156.984370216. For a dropped kind, "line" is the reason it was dropped: no evidence in FINDINGS (say what is missing), or a stake too small (cite the figure). If the ONLY thing missing is a figure the owner of the company knows and no public page has (for example its own share in a region, its own export sales, its own energy bill) the kind is not dropped for good: keep "kept": false and add "awaiting":{"question":"<one question in plain Vietnamese that asks that one figure>","unit":"%"} (at most 3 kinds, never for a kind with a public figure missing). A kind with OWNER ANSWERS in FINDINGS has that figure: use it as the stake.
`;

const F4_OPTIONS = `  (5) "entries" of kind "option", exactly 3 per kept kind, and the three rows of one kind carry the identical "direction" text: option "0" (keep as is), "A", "B": {"kind":"option","direction":"<kind label>: <short name>","directionKind":"region","basis":["C7","B10"],"option":"A","summary":"","scoreAgainstD1":"how it serves the number-1 objective in D1","gains":[],"giveUps":[],"constraintChecks":[{"elementId":"E1","verdict":"ok|exceeds|unknown","note":""}]}. "basis" lists the element ids it rests on (at least 1, only ids that appear in FINDINGS), "summary" names them in brackets, e.g. "(B13, G4)".
  (6) constraintChecks: check each option against the constraints E1, E2, E4, E5 by element id, and judge the option at its FULL commitment (the plant, the equipment, the purchase price, the new warehouse), never only its first step (screen, compare, quote). If the cost of the option is in FINDINGS, compare it with the E figure: "ok" or "exceeds", and quote both numbers in the note. If the cost is not in FINDINGS, the verdict is "unknown" and the note says so and gives the ceiling from E1 in its own digits, for example "Chưa có giá mua; trần tiền dùng được khoảng 1435,6 tỷ (E1), sau khi chừa vốn vận hành." Never write "ok" because the first step is cheap. Option "0" (keep as is) may be "ok". Use "unknown" without a figure only when FINDINGS give no figure for that constraint.
  A direction is one of the ${KIND_COUNT} kinds. A plant tactic or a sales tactic (cut waste, quote a project, schedule delivery, buy materials, set payment terms, stock levels) is NOT a direction: those are rules and go in G5. status "inferred".`;

/** Việc của từng mục trong lượt tổng hợp; lát nào chỉ nhận phần của mình. */
const SYNTHESIS_TASKS: Readonly<Partial<Record<ElementId, string>>> = {
  F1: '- F1: a vision draft for 3 to 5 years, built from what the company has published (F2 if present) and the findings. status "inferred", "basis" lists the element ids it rests on. It is a draft the owner will edit.',
  F4: `${F4_KINDS}${F4_OPTIONS}`,
  G5: '- G5: 5 to 10 rules an owner can check as yes or no from a number or a document, written as a numbered list inside "summary" ("1. ...\n2. ..."). Operational practices belong here: how to approve a quote, buy raw material, promise a delivery date, set payment terms. Each rule names what to check. status "inferred".',
  G7: '- G7: the numbers the owner should watch. In "figures" put one figure per number to watch (4 to 8): "label" is what to watch (for example "Tỷ giá trung tâm"), "value", "unit" and "period" are the value as of today, exactly as written in FINDINGS (the same digits); "sources" lists the URLs of the findings it comes from; "basis" lists the element ids. Do NOT write any limit, threshold or "vượt mức": the tolerance belongs to the owner and is asked separately. "summary" is one sentence. status "inferred".',
  D1: '- D1: your suggestion for the number-1 objective of the owner, one of: tăng doanh thu, giữ biên lãi, giữ tiền mặt, đúng luật, khách hài lòng. status "inferred", "basis" lists the element ids, and the summary starts with "Gợi ý:" and gives the reason.',
  B11: '- B11: how this company compares with the competitors of B10 (the list leaves out the company itself; the summary of B10 gives the position of the company when a report states it): where stronger, where weaker. "inferred" with "basis".',
};

const REJECT_HINTS: Readonly<Record<RejectRule, string>> = {
  shape: 'the item did not match the required JSON shape (elementId, status, summary; entries of the exact kinds above)',
  no_source: 'status "sourced" needs at least one URL you opened',
  no_basis: 'status "inferred" needs a non-empty "basis" list of element ids from FINDINGS',
  no_mitigation: 'every risk entry needs a "mitigation"',
  no_direction_kind: 'every option entry needs "directionKind", exactly one of the listed kinds',
  unknown_basis: 'every option entry needs "basis" with at least one element id that appears in FINDINGS (ids that are not in FINDINGS are ignored)',
  missing_option: 'every direction needs all three options "0", "A" and "B" with the same "direction" text',
  duplicate_kind: 'two directions had the same kind; use a different kind for each direction',
  too_few_directions: 'give 2 to 3 directions of different kinds, each with options 0, A and B',
  too_few_rules: 'give 5 to 10 numbered rules',
  no_watch_figure: 'give figures copied exactly from FINDINGS',
  tactic: 'a direction was a plant or sales tactic; tactics go to G5, give a direction of one of the 9 kinds',
  macro_stake: 'a kept direction rested only on a whole-economy total (for example national public investment): its "vì sao chọn" line must cite the stake of that kind from FINDINGS: the cost line it cuts, the market or segment sales of that product, the share gap or regional market, what would be bought',
  total_stake: 'a kept direction cited only the total revenue or the total cash of the company (every kind touches them): its "vì sao chọn" line must cite the part this kind moves (streamline: the cost line, for example cost of goods = revenue - gross profit with the arithmetic written out; product: its market or segment sales; region: the share gap or regional market; acquire: what would be bought, cash only next to it)',
  no_d1_link: 'a kept direction must serve D1 (the number-1 objective): its "vì sao chọn" line must end with one sentence starting "Phục vụ mục tiêu số 1" that says how the direction serves D1',
  needs_capital: 'the plan or the latest year is a loss, or D1 is to hold cash: a kept direction needs new capital that is not shown to fit under the E1 cash ceiling; keep only directions whose option A or B costs a sourced figure below that ceiling (E1 verdict "ok" with both numbers in the note), or kinds that release cash',
  streamline_cost_only: 'the plan or the latest year is a loss, or D1 is to hold cash: "Tinh gọn" must be judged on the item that drives the loss and on the days of stock (C8), with their figures from FINDINGS, not only on the cost of goods',
  old_year: 'a "vì sao chọn" line used the figures of an older year while C6 has a newer full year: use the newest year in FINDINGS',
  no_stake: 'every kept direction needs a "kindsConsidered" line with kept true that cites at least one figure exactly as written in FINDINGS; a derived figure must show its arithmetic from figures in FINDINGS (a - b, a x b, a x 1%)',
  ok_on_first_step: 'an option that needs equipment, a plant, a purchase or a new warehouse was marked "ok" on E1 from its first step: judge the full commitment (logged only; the code repairs it)',
  unknown_with_figure: 'E1 or E2 has figures in FINDINGS: every option needs a real verdict ("ok" or "exceeds") on that constraint, with the figure quoted in the note, not "unknown" (except an option that needs a plant, equipment or a purchase whose cost is not in FINDINGS: "unknown" with the E1 ceiling in the note)',
  kinds_skipped: 'list all 9 kinds in "kindsConsidered", each with a line',
  absent: 'the item was missing from the reply; return it',
  page: 'a figure must be on the page you cite, or the URL carried a temporary token that expires; cite the page where the figure is printed, with a stable URL',
  source_period: 'a figure for a quarter or month needs a source published after the end of that period; use the newest document',
  latest: 'a newer period exists than the one given (a newer quarter of the statements, a newer month of an index); give the newest; a monthly series gives the single month AND the total from the start of the year together, each with its own period label',
  scope: 'say whether a revenue figure is gross (doanh thu) or net of deductions (doanh thu thuần) and compare like with like',
  unit: 'the unit does not match the figure on the page (tỷ đồng, triệu đồng, tấn, %); copy the unit as the page prints it; an amount per person or per item keeps its natural unit (triệu đồng/tháng, đồng/chỉ), never tỷ đồng',
  own_scale: 'a figure of C3, C7, E2 or G4, and the stake of a kept direction, must be the size of this company, not a whole-economy or whole-industry figure and not an amount above 3 times its total assets',
  market_scale: 'this company is private: the stake of a kept direction is the size of a market, a product group or a platform, not what this company moves. Use the company\'s OWN figure (its sales of that product, channel or region, its share, its capacity, its cost line) from its pages or OWNER ANSWERS; the market size may stand beside it, never alone. If no own figure exists, keep "kept": false with "awaiting" and the one question that asks it',
  consistent: 'two elements gave different values for the same thing (for example the number of stores); give one value or say why they differ',
  after_period: 'an amount approved after the balance date (a dividend, a buyback) must be subtracted from the cash and named with its source',
  sourced_or_asked: 'a number in the summary must be a figure in "figures" with a source, or the owner is asked',
  same_doc: 'a statement already opened for another element holds this element too; read it there',
  owner_call: 'a choice that belongs to the owner (a limit, a ceiling, an appetite, who decides) is never "sourced": give it as "inferred" with a basis and "suggested", or "missing"; a threshold figure belongs to the owner',
  rate_span: 'a growth or change rate must say what it is measured against: "span" "yoy" (against the same period last year), "ytd" (from the start of the year to a date, put the date in the label), "year" (a full year) or "point" (at one date); a rate for one span is never given for another; look the source over once more for the period, and if it really does not say, return the figure unchanged without a span rather than guess one',
  share_base: 'a percentage that is a share (a region, a channel, a product line) must say what it is a share of in "of" (for example "doanh thu thuần năm 2025") and carry its own period; "Miền Bắc 38%" alone is not enough',
  undated: 'a figure from a page with no date (a job post, a listing) has the period "không rõ ngày" and never sets a period',
  call_failed: 'the whole call failed or timed out, so no element of this slice was read (logged only; the dossier shows the element as missing with a reason)',
};

/** Nhắc lần thử lại: mục nào bị loại và vì quy tắc nào. Chỉ có mã mục và quy tắc, không có nội dung của lần trước. */
export function rejectionNote(rejected: readonly Rejection[]): string {
  const lines = rejected.map((r) => `- ${r.elementId}: ${REJECT_HINTS[r.rule]}.`);
  return `Your previous reply for these elements was rejected. Answer again, returning only these elements, and fix exactly these problems:\n${lines.join('\n')}`;
}

/** F4 một lượt (`all`), hay tách hai lượt: xét chín loại (`kinds`), rồi viết phương án cho các loại đã giữ (`options`). */
export type F4Part = 'all' | 'kinds' | 'options';

const F4_KINDS_ONLY = `${F4_KINDS}
  This step writes ONLY steps (1) to (4): return F4 with "status":"inferred", a one-sentence "summary", "basis" and "kindsConsidered". Do not write "entries": the options are written in the next step for the kinds you keep.`;

const F4_OPTIONS_ONLY = `- F4: the options for the kinds kept in KIND REVIEW. Return F4 with "status":"inferred", a one-sentence "summary" and "basis", and "entries" only; the kinds are already decided. Work from step (5):
${F4_OPTIONS}`;

/** Công ty chưa niêm yết: lợi ích là số của riêng công ty, và mọi phương án có trần tiền hoặc chờ số từ chủ. */
const F4_PRIVATE = `  PRIVATE COMPANY (not listed): the stake of a kept kind is the company's OWN figure: its sales of that product, channel or region, its share, its capacity, its cost line or its cash, taken from its own pages or from OWNER ANSWERS. The size of a market, a product group or a platform (for example the sales of a whole category on e-commerce platforms) is the market, not what this company moves: it may stand beside the stake, never be the stake. When the only figure is the market's, keep "kept": false and add "awaiting" with the one question that asks the company's own figure. Every option "A" and "B" carries an E1 check: "ok" or "exceeds" with the cost and the E1 ceiling when both are in FINDINGS, otherwise "unknown"; where E1 has no figure the code writes "Chờ số từ anh/chị" and the question is asked, so do not invent a ceiling.`;

const f4Task = (part: F4Part): string => (part === 'kinds' ? F4_KINDS_ONLY : part === 'options' ? F4_OPTIONS_ONLY : (SYNTHESIS_TASKS.F4 as string));

/** Các loại đã giữ và đã bỏ của lượt xét loại, đưa sang lượt viết phương án. */
export function kindReviewText(reviews: readonly aop.KindReview[]): string {
  return reviews.map((r) => `- ${r.directionKind} (${r.kept ? 'KEPT' : 'dropped'}): ${r.line}${r.basis?.length ? ` [basis ${r.basis.join(', ')}]` : ''}`).join('\n');
}

export function synthesisPrompt(
  now: Date,
  host: string,
  seed: SiteSeed | undefined,
  digest: string,
  lean = false,
  ids: readonly ElementId[] = SECTION_ELEMENTS.synthesis,
  fix = '',
  f4: F4Part = 'all',
  decided = '',
  own = false,
): string {
  const tasks = ids.map((id) => (id === 'F4' ? `${f4Task(f4)}${own ? `\n${F4_PRIVATE}` : ''}` : SYNTHESIS_TASKS[id])).filter(Boolean).join('\n');
  const settled = f4 === 'options' && decided ? `\nKIND REVIEW (already decided in the previous step, do not change it; write "entries" for the kept kinds only, and omit "kindsConsidered"):\n${decided}\n` : '';
  return `${rules(now, lean)}

SECTION: synthesis. Use the findings below as your main input; web search is allowed only to check recent news.
${seedBlock(seed, host, undefined)}

FINDINGS SO FAR:
${digest}
${settled}
${fix ? `${fix}\n\n` : ''}Write these elements:
${tasks}
Elements:
${briefLines(ids)}`;
}

export const SECTION_LABELS: Readonly<Record<SectionKey, string>> = {
  macro: 'Đang tìm số liệu kinh tế vĩ mô của Việt Nam',
  industry: 'Đang tìm tình hình ngành và đối thủ',
  company: 'Đang đọc báo cáo tài chính và báo cáo thường niên của công ty',
  regulation: 'Đang tìm quy định, rủi ro và ràng buộc',
  synthesis: 'Đang soạn tầm nhìn, hướng đi và điểm xem lại',
};
