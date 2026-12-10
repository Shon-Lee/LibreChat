import type { aop } from 'librechat-data-provider';
import type { ResearchProgress } from '../research/client';
import type { TitleReader } from './pages';
import { describeProgress, titleOf } from '../research/progress';

/** Các lần đọc cùng một tên miền chờ nhau chừng này rồi mới hiện một dòng. */
const MERGE_MS = 2_500;
/** Nhan đề trang chờ tối đa chừng này; quá thì dùng đoạn cuối đường dẫn. */
const TITLE_WAIT_MS = 3_200;

export interface Steps {
  /** Một việc của mô hình: tìm thì hiện ngay (sau các dòng đọc đang chờ), đọc thì gom theo tên miền. */
  push: (p: ResearchProgress) => void;
  /** Hiện nốt các dòng đọc đang chờ và đợi cho tới khi mọi dòng đã phát. */
  flush: () => Promise<void>;
}

interface Group {
  host: string;
  first: string;
  urls: Set<string>;
}

const withTimeout = <T>(work: Promise<T>, ms: number, fallback: T): Promise<T> =>
  new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    (timer as { unref?: () => void }).unref?.();
    work.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      },
    );
  });

/**
 * Dòng tiến độ của lượt tìm web: mỗi lần tìm là một dòng; các lần đọc cùng một tên miền gộp thành một dòng có số trang;
 * mỗi dòng đọc có nhan đề (thẻ title của trang, không có thì đoạn cuối đường dẫn đọc được, không có nữa thì nói rõ là trang của tên miền đó).
 */
export function createSteps(emit: (step: aop.AiChatStep) => void, readTitle?: TitleReader, mergeMs = MERGE_MS): Steps {
  let groups = new Map<string, Group>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let queue: Promise<void> = Promise.resolve();

  const line = async (g: Group): Promise<aop.AiChatStep> => {
    let title: string | undefined;
    if (readTitle) title = (await withTimeout(readTitle(g.first), TITLE_WAIT_MS, null)) ?? undefined;
    if (!title) {
      try {
        title = titleOf(new URL(g.first).pathname);
      } catch {
        title = undefined;
      }
    }
    const where = g.urls.size > 1 ? `${g.host}, ${g.urls.size} trang` : g.host;
    const label = title ? `Đang đọc: ${title} (${where})` : `Đang đọc: ${g.urls.size > 1 ? `${g.urls.size} trang` : 'một trang'} của ${g.host}`;
    return { label, phase: 'read', source: { ...(title ? { title } : {}), host: g.host } };
  };

  const release = (): void => {
    if (timer) clearTimeout(timer);
    timer = undefined;
    const pending = [...groups.values()];
    groups = new Map();
    if (!pending.length) return;
    queue = queue.then(async () => {
      for (const g of pending) emit(await line(g));
    });
  };

  return {
    push(p) {
      if (p.kind === 'read') {
        const d = describeProgress(p);
        const host = d?.source?.host;
        if (!host) return;
        const g = groups.get(host) ?? { host, first: p.url, urls: new Set<string>() };
        g.urls.add(p.url);
        groups.set(host, g);
        if (!timer) {
          timer = setTimeout(release, mergeMs);
          (timer as { unref?: () => void }).unref?.();
        }
        return;
      }
      release();
      const d = describeProgress(p);
      if (!d) return;
      queue = queue.then(() => emit({ label: d.label, phase: 'search', ...(d.query ? { query: d.query } : {}) }));
    },
    async flush() {
      release();
      await queue;
    },
  };
}
