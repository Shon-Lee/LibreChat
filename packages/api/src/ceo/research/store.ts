import type { aop } from 'librechat-data-provider';
import type { SectionKey } from './elements';

/** Điều đọc được từ website của khách, làm hạt giống cho các lượt tìm. */
export interface SiteSeed {
  companyName: string;
  industryLabel: string;
  archetype: aop.ArchetypeId;
  products: string[];
  pagesRead: string[];
  /** Vài dòng mô tả công ty, soạn từ chính các trang đã đọc. */
  summary: string;
}

/** Điều lượt tìm công ty rút ra về chính công ty. `listed` và `ticker` quyết định có được hỏi chủ số liệu đã công bố hay không. */
export interface CompanyMeta {
  name?: string;
  industryLabel?: string;
  archetype?: aop.ArchetypeId;
  vsic?: string;
  listed?: boolean;
  ticker?: string;
}

export type ResearchJobStatus = 'running' | 'done' | 'error';

/** Một việc nghiên cứu và phần hồ sơ đã có, lưu sau mỗi lượt để tải lại trang vẫn nối tiếp được. */
export interface ResearchJob {
  id: string;
  userId: string;
  companyId: string;
  host: string;
  status: ResearchJobStatus;
  request: aop.ResearchRequest;
  seed?: SiteSeed;
  steps: string[];
  /** Cùng thứ tự với `steps`: mỗi dòng kèm phần, giai đoạn và tiến độ. Việc cũ lưu trước khi có trường này thì vắng. */
  stepEvents?: aop.ResearchStep[];
  items: aop.DossierItem[];
  failures: aop.DossierFailure[];
  sectionsDone: SectionKey[];
  cached: { macro?: boolean; industry?: boolean; company?: boolean };
  /** Điều công ty cho biết về chính nó trong lượt tìm công ty: tên, ngành, loại hình. */
  companyMeta?: CompanyMeta;
  dossier?: aop.Dossier;
  errorMessage?: string;
  /** `CEO_AI_QUOTA` khi việc lỗi vì dịch vụ AI tạm dừng; `research_masker_lost` khi mất hoặc hết hạn bảng ánh xạ PII. */
  errorCode?: aop.ResearchErrorCode;
  createdAt: number;
  updatedAt: number;
  /** Hết hạn này mà chưa xong thì việc coi như bị bỏ dở và lần tải lại sau sẽ làm tiếp. */
  leaseUntil: number;
}

export interface ResearchStore {
  saveJob(job: ResearchJob): Promise<void>;
  getJob(scope: { userId: string; companyId: string }, id: string): Promise<ResearchJob | null>;
  /** Việc cùng công ty và cùng tên miền đang chạy và chưa hết hạn giữ chỗ, nếu có. */
  findActiveJob(scope: { userId: string; companyId: string }, host: string, now: number): Promise<ResearchJob | null>;
  /** Việc đã kết thúc (xong hoặc lỗi) gần nhất của công ty và tên miền này; nền cho `retry`. */
  findLatestJob(scope: { userId: string; companyId: string }, host: string): Promise<ResearchJob | null>;
  /** Các việc nghiên cứu đã lưu của công ty này (mới nhất trước), dùng để nạp danh sách tên người đã phát hiện cho chat (M1). */
  listCompanyJobs?(scope: { userId: string; companyId: string }): Promise<ResearchJob[]>;
  /** Nhận làm tiếp một việc bị bỏ dở: chỉ một người thắng, người đó được giữ chỗ tới `leaseUntil`. */
  claimJob(scope: { userId: string; companyId: string }, id: string, expectedLeaseUntil: number, leaseUntil: number): Promise<boolean>;
  /** Kết quả dùng chung đã lưu, nếu còn trong hạn `maxAgeMs`. */
  getCache(key: string, maxAgeMs: number): Promise<aop.DossierItem[] | null>;
  putCache(key: string, items: aop.DossierItem[]): Promise<void>;
}

/** Bộ nhớ trong tiến trình: dùng cho Express chạy thử và cho kiểm thử. Bản chạy thật ở rìa lưu trong D1. */
export function createMemoryResearchStore(now: () => number = Date.now): ResearchStore & {
  readonly jobs: Map<string, ResearchJob>;
  readonly cache: Map<string, { at: number; items: aop.DossierItem[] }>;
} {
  const jobs = new Map<string, ResearchJob>();
  const cache = new Map<string, { at: number; items: aop.DossierItem[] }>();
  return {
    jobs,
    cache,
    async saveJob(job) {
      jobs.set(job.id, structuredClone(job));
    },
    async getJob(scope, id) {
      const job = jobs.get(id);
      return job && job.userId === scope.userId && job.companyId === scope.companyId ? structuredClone(job) : null;
    },
    async findActiveJob(scope, host, now) {
      for (const job of jobs.values()) {
        if (job.userId === scope.userId && job.companyId === scope.companyId && job.host === host && job.status === 'running' && job.leaseUntil > now) {
          return structuredClone(job);
        }
      }
      return null;
    },
    async findLatestJob(scope, host) {
      let best: ResearchJob | null = null;
      for (const job of jobs.values()) {
        if (job.userId !== scope.userId || job.companyId !== scope.companyId || job.host !== host || job.status === 'running') continue;
        if (!best || job.updatedAt >= best.updatedAt) best = job;
      }
      return best ? structuredClone(best) : null;
    },
    async listCompanyJobs(scope) {
      const matched: ResearchJob[] = [];
      for (const job of jobs.values()) {
        if (job.userId === scope.userId && job.companyId === scope.companyId) {
          matched.push(structuredClone(job));
        }
      }
      return matched.sort((a, b) => b.updatedAt - a.updatedAt);
    },
    async claimJob(scope, id, expectedLeaseUntil, leaseUntil) {
      const job = jobs.get(id);
      if (!job || job.userId !== scope.userId || job.companyId !== scope.companyId || job.leaseUntil !== expectedLeaseUntil) return false;
      job.leaseUntil = leaseUntil;
      return true;
    },
    async getCache(key, maxAgeMs) {
      const hit = cache.get(key);
      return hit && now() - hit.at <= maxAgeMs ? structuredClone(hit.items) : null;
    },
    async putCache(key, items) {
      cache.set(key, { at: now(), items: structuredClone(items) });
    },
  };
}
