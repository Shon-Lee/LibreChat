import { aop } from 'librechat-data-provider';
import type { CeoCompany, CeoFile, CeoMessage, CeoPlanContent } from 'librechat-data-provider';
import type { KnowledgeDoc } from './parse';
import type { WeknoraClient } from './weknora';
import type { KnowledgeHit, KnowledgeIndex } from './chunks';
import { createKnowledgeIndex, rrfFuse } from './chunks';
import { buildStrategyDossier } from '../advisor/dossier';
import { eaSystemDocs } from '../advisor/eaSystem';
import { nfc, sha256 } from './parse';
import { dossierDocs } from './dossier';

export const KNOWLEDGE_HEADING = '#KHO_TRI_THUC_CHUNG';

export interface HybridRetriever {
  index: KnowledgeIndex;
  /** `directory` names the company's people and partners, masked before the query leaves. */
  retrieve(query: string, topK?: number, directory?: aop.PiiDirectory): Promise<KnowledgeHit[]>;
}

/** Local chunk index always; WeKnora hybrid search is fused in when a client is configured. */
export function createHybridRetriever(options: {
  index?: KnowledgeIndex;
  weknora?: WeknoraClient | null;
}): HybridRetriever {
  const index = options.index ?? createKnowledgeIndex();
  return {
    index,
    async retrieve(query, topK = 5, directory) {
      const local = index.search(query, topK * 2);
      let remote: KnowledgeHit[] = [];
      if (options.weknora) {
        const masker = aop.createPiiMasker(directory);
        const safeQuery = masker.mask(query);
        aop.logScrub('ceo_weknora_search', masker);
        remote = await options.weknora.search(safeQuery, topK * 2);
      }
      if (!remote.length) {
        return local.slice(0, topK);
      }
      const byKey = new Map<string, KnowledgeHit>();
      const key = (hit: KnowledgeHit) => `${hit.via}:${hit.docId}:${hit.chunk}`;
      for (const hit of [...remote, ...local]) {
        byKey.set(key(hit), hit);
      }
      const fused = rrfFuse([remote.map(key), local.map(key)]);
      return [...fused.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, topK)
        .map(([k, score]) => ({ ...(byKey.get(k) as KnowledgeHit), score }));
    },
  };
}

/** The block added to every thread turn so every topic reads the same company store. */
export function formatKnowledgeBlock(hits: KnowledgeHit[], maxChars = 3600): string {
  if (!hits.length) {
    return '';
  }
  const lines: string[] = [
    `${KNOWLEDGE_HEADING}`,
    'Trích từ kho tri thức của đúng công ty này. Khi dùng, ghi nguồn [n]; không có trong kho thì nói chưa có.',
  ];
  let used = lines.join('\n').length;
  hits.forEach((hit, i) => {
    const body = hit.text.length > 700 ? `${hit.text.slice(0, 700)}…` : hit.text;
    const line = `[${i + 1}] (${hit.tier}) ${hit.title}: ${body}`;
    if (used + line.length > maxChars) {
      return;
    }
    used += line.length;
    lines.push(line);
  });
  return lines.length > 2 ? lines.join('\n') : '';
}

const doc = (id: string, title: string, text: string, tier: KnowledgeDoc['tier']): KnowledgeDoc => {
  const clean = nfc(text).trim();
  return { id, title: nfc(title), text: clean, tier, sha256: sha256(clean) };
};

function planDocs(plan: CeoPlanContent, company: CeoCompany, files: CeoFile[]): KnowledgeDoc[] {
  const docs: KnowledgeDoc[] = [];
  const targets = plan.functions.flatMap((fn) =>
    fn.targets.map(
      (t) =>
        `${fn.key}: ${t.title} (${t.metric}) ${t.from ?? '?'} -> ${t.to} ${t.unit}, vai ${t.ownerRole}` +
        (t.earlyWarning
          ? `; đèn báo sớm: ${t.earlyWarning.indicator}, vàng ${t.earlyWarning.yellowThreshold}, đỏ ${t.earlyWarning.redThreshold}`
          : ''),
    ),
  );
  docs.push(
    doc(
      'plan',
      `Kế hoạch năm ${plan.year}`,
      [plan.headline, plan.bottleneck ?? '', ...plan.notDo, ...targets].join('\n'),
      'owner',
    ),
  );
  const red = plan.redLines ?? plan.strategyBlocks?.redLines ?? [];
  if (red.length) {
    docs.push(
      doc(
        'redlines',
        'Ranh giới đỏ',
        red
          .map(
            (r) =>
              `${r.label}: hiện ${r.current} ${r.unit}, vàng ${r.yellowThreshold}, đỏ ${r.redLimit}. ${r.autoRule}`,
          )
          .join('\n'),
        'owner',
      ),
    );
  }
  for (const flow of plan.flows ?? []) {
    docs.push(
      doc(
        `flow:${flow.slug}`,
        `Luồng việc: ${flow.title}`,
        [
          flow.summary,
          ...flow.steps.map(
            (s) => `Bước ${s.order} (${s.actorRole}): ${s.action}; bằng chứng ${s.proofUsed}`,
          ),
          ...flow.gaps.map(
            (g) => `Chỗ rò ${g.type} bước ${g.stepOrder}: ${g.title}; ${g.moneyOrHoursLeak}`,
          ),
          ...flow.incidents.map(
            (i) => `Sự cố ${i.date} bước ${i.stepOrder}: ${i.note} (${i.amountVnd} đồng)`,
          ),
        ].join('\n'),
        'owner',
      ),
    );
  }
  try {
    docs.push(...dossierDocs(plan.dossier ?? buildStrategyDossier({ company, plan, files })));
  } catch {
    // A plan the dossier model cannot read still keeps its plan, red-line and flow documents.
  }
  return docs;
}

/** Everything the company has told or given us, as documents keyed by a stable id. */
export function buildCompanyDocs(params: {
  company: CeoCompany;
  files: CeoFile[];
  plan?: CeoPlanContent | null;
  history?: CeoMessage[];
}): KnowledgeDoc[] {
  const { company, files, plan, history } = params;
  const docs: KnowledgeDoc[] = [
    doc(
      'company',
      `Hồ sơ ${company.name}`,
      `${company.name}. ${company.customIndustry ?? ''} ${company.region}. ${company.description}. Doanh thu năm ngoái ${company.revenueLastYear} đồng; tiền mặt ${company.cashOnHand} đồng; chi phí cố định tháng ${company.monthlyFixedCost} đồng; ${company.headcount} người.`,
      'owner',
    ),
  ];
  for (const file of files) {
    if (file.readStatus === 'unread') {
      continue;
    }
    docs.push(
      doc(
        `file:${file.id}`,
        file.name,
        [
          file.summary,
          ...file.numbers.map((n) => `${n.label} = ${n.value} ${n.unit} [${n.where}]`),
        ].join('\n'),
        'file',
      ),
    );
  }
  if (plan) {
    docs.push(...planDocs(plan, company, files));
  }
  const notes = (history ?? []).filter((m) => m.role === 'owner').map((m) => m.text);
  if (notes.length) {
    docs.push(doc('notes', 'Ghi chú chủ doanh nghiệp', notes.join('\n'), 'owner'));
  }
  return docs.filter((d) => d.text.length > 0);
}

/** Per-company stores so every thread of one company reads the same chunk index. */
export function createCompanyKnowledge(options: { weknora?: WeknoraClient | null; topK?: number }) {
  const stores = new Map<string, HybridRetriever>();
  return {
    async contextFor(input: {
      company: CeoCompany;
      files: CeoFile[];
      plan: { content: CeoPlanContent } | null;
      history: CeoMessage[];
      text: string;
      directory?: aop.PiiDirectory;
    }): Promise<string> {
      let store = stores.get(input.company.id);
      if (!store) {
        store = createHybridRetriever({ weknora: options.weknora });
        stores.set(input.company.id, store);
      }
      for (const d of buildCompanyDocs({
        company: input.company,
        files: input.files,
        plan: input.plan?.content,
        history: input.history,
      })) {
        store.index.upsert(d);
      }
      const hits = await store.retrieve(input.text, options.topK ?? 5, input.directory);
      return formatKnowledgeBlock(hits);
    },
  };
}
