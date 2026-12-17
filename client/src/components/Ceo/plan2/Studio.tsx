import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAtom } from 'jotai';
import { FolderOpen, Menu, MessageSquare, Plus } from 'lucide-react';
import type { aop } from 'librechat-data-provider';
import type { Plan2Host } from './context';
import type { Plan2Ui } from './state';
import { DocBody, QuestionsDoc, ResearchDoc, SheetDoc } from './docs';
import { Plan2Provider, usePlan2 } from './context';
import { SAMPLES, sampleFlowAtom } from './state';
import { studioNavCollapsedAtom } from '../intake/layout';
import { DocFoot, DocHead } from './DocHead';
import Sidebar from './Sidebar';
import Chat from './Chat';
import './plan2.css';
import '../claude-chatgpt-ds.css';

function DocColumn() {
  const { ui } = usePlan2();
  let body;
  if (ui.step === 2) {
    body = <ResearchDoc />;
  } else if (ui.step === 3) {
    body = <SheetDoc />;
  } else if (ui.step === 4) {
    body = <QuestionsDoc />;
  } else {
    body = <DocBody doc={ui.doc} />;
  }
  return (
    <section className="p2-doc" aria-label="Tài liệu">
      <DocHead />
      <div className="p2-doc-b" key={`${ui.step}.${ui.doc}.${ui.card}`}>
        {body}
      </div>
      {ui.step === 3 && <DocFoot />}
    </section>
  );
}

function MobileTop({ onNew }: { onNew?: () => void }) {
  const { plan, act } = usePlan2();
  return (
    <div className="p2-mtop">
      <button
        type="button"
        className="p2-ico"
        aria-label="Mở danh sách tài liệu"
        onClick={() => act.set({ drawer: true })}
      >
        <Menu className="p2-i" aria-hidden="true" />
      </button>
      <span className="nm">{plan.company.name}</span>
      <button type="button" className="p2-ico" aria-label="Tạo kế hoạch mới" onClick={onNew}>
        <Plus className="p2-i" aria-hidden="true" />
      </button>
    </div>
  );
}

function MobileTabs() {
  const { ui, act } = usePlan2();
  return (
    <nav className="p2-mtabs" aria-label="Chế độ xem">
      <button
        type="button"
        className={ui.pane === 'chat' ? 'on' : undefined}
        aria-pressed={ui.pane === 'chat'}
        onClick={() => act.setPane('chat')}
      >
        <MessageSquare className="p2-i" aria-hidden="true" /> Trò chuyện
      </button>
      <button
        type="button"
        className={ui.pane === 'doc' ? 'on' : undefined}
        aria-pressed={ui.pane === 'doc'}
        onClick={() => act.setPane('doc')}
      >
        <FolderOpen className="p2-i" aria-hidden="true" /> Kế hoạch &amp; Bản lưu
      </button>
    </nav>
  );
}

function Shell({ notice }: { notice: string }) {
  const { ui, act, host } = usePlan2();
  const [navCollapsed] = useAtom(studioNavCollapsedAtom);
  useEffect(() => {
    if (!ui.drawer) {
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        act.set({ drawer: false });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ui.drawer, act]);
  return (
    <div
      className="p2-shell"
      data-m={ui.pane}
      data-step={ui.step}
      data-nav-collapsed={navCollapsed ? 'true' : undefined}
    >
      <MobileTop onNew={host.onNew} />
      <Sidebar />
      <Chat />
      <DocColumn />
      <MobileTabs />
      {notice && (
        <div className="p2-toast" role="status">
          {notice}
        </div>
      )}
    </div>
  );
}

/**
 * The version 2 plan screens for any `Plan2`, from a sample fixture or from the company's own
 * figures; the host supplies what the buttons outside the plan do.
 */
export function Plan2Screens({
  plan,
  ui,
  onUi,
  host,
  notice = '',
}: {
  plan: aop.plan2.Plan2;
  ui: Plan2Ui;
  onUi: (update: (ui: Plan2Ui) => Plan2Ui) => void;
  host: Plan2Host;
  notice?: string;
}) {
  return (
    <div className="p2-root" data-company={plan.company.site}>
      <Plan2Provider plan={plan} ui={ui} onUi={onUi} host={host}>
        <Shell notice={notice} />
      </Plan2Provider>
    </div>
  );
}

const SAMPLE_NOTES = {
  data: 'Đây là công ty mẫu. Để nạp sổ sách thật, bấm + Mới và bắt đầu với công ty của anh/chị.',
  version:
    'Bản 1 là bản trước khi anh/chị xác nhận bảng, còn nhiều số ước. Công ty mẫu chỉ mở bản 2.',
};

/** How long the sample's reading step shows before the sheet it filled in opens. */
const SAMPLE_READ_MS = 5000;

/** The two sample companies, walked from the reading step to the finished plan. */
export default function SampleStudio() {
  const [flow, setFlow] = useAtom(sampleFlowAtom);
  const [notice, setNotice] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout>>();

  const note = useCallback((text: string) => {
    setNotice(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotice(''), 3200);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  const onUi = useCallback(
    (update: (ui: Plan2Ui) => Plan2Ui) => setFlow((f) => (f ? { ...f, ui: update(f.ui) } : f)),
    [setFlow],
  );

  const step = flow?.ui.step;
  useEffect(() => {
    if (step !== 2) {
      return;
    }
    const t = setTimeout(() => onUi((u) => (u.step === 2 ? { ...u, step: 3 } : u)), SAMPLE_READ_MS);
    return () => clearTimeout(t);
  }, [step, onUi]);

  const host = useMemo<Plan2Host>(
    () => ({
      onLoadData: () => note(SAMPLE_NOTES.data),
      onBooks: () => note(SAMPLE_NOTES.data),
      onNew: () => setFlow(null),
      versions: [
        { id: '2', label: 'Bản 2 · 12/12' },
        { id: '1', label: 'Bản 1 · 11/12' },
      ],
      onVersion: (id) => {
        if (id !== '2') {
          note(SAMPLE_NOTES.version);
        }
      },
      dataAsOf: '30/11/2026',
      draftDate: '12/12/2026',
    }),
    [note, setFlow],
  );

  if (!flow) {
    return null;
  }
  return (
    <Plan2Screens plan={SAMPLES[flow.key]} ui={flow.ui} onUi={onUi} host={host} notice={notice} />
  );
}
