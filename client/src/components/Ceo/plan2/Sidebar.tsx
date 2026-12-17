import { useAtom } from 'jotai';
import {
  BarChart3,
  BookMarked,
  BookOpen,
  Building2,
  CalendarDays,
  CircleAlert,
  Compass,
  Droplets,
  FileSpreadsheet,
  LayoutDashboard,
  MessageSquareText,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  ShieldCheck,
  Sliders,
  SlidersHorizontal,
  TrendingUp,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { studioNavCollapsedAtom } from '../intake/layout';
import { docState, estIdx, typedN, warnReason } from './model';
import { usePlan2 } from './context';
import { DOCS, cx } from './labels';

const DOC_ICONS: readonly LucideIcon[] = [
  LayoutDashboard,
  TrendingUp,
  Droplets,
  MessageSquareText,
  Package,
  BarChart3,
  Sliders,
  CalendarDays,
  Users,
  Wallet,
  ShieldCheck,
];

function CompanyCard() {
  const { plan, ui } = usePlan2();
  const { name, sub, site, numbers, questions } = plan.company;
  const est = estIdx(plan, ui).length;
  let line;
  if (ui.step === 2) {
    line = (
      <>
        Đang tìm hiểu <span className="k">{site}</span> · {plan.extra.have}
      </>
    );
  } else if (ui.step === 3) {
    line = (
      <>
        <span className="k">
          {ui.ok.length}/{numbers.length}
        </span>{' '}
        thông tin gốc đã xác nhận
      </>
    );
  } else if (ui.step === 4) {
    line =
      ui.q < questions.length ? (
        <>
          Đã xác nhận bảng · còn <span className="k">{questions.length - ui.q}</span> câu và 1
          ngưỡng
        </>
      ) : (
        <>
          Đã xác nhận bảng · còn <span className="k">1</span> ngưỡng tiền
        </>
      );
  } else if (est > 0) {
    line = (
      <>
        <span className="k">
          {est}/{numbers.length}
        </span>{' '}
        thông tin gốc đang ước theo ngành
      </>
    );
  } else {
    line = (
      <>
        Đủ thông tin gốc · anh/chị gõ <span className="k">{typedN(ui)}</span> câu
      </>
    );
  }
  return (
    <div className="p2-co-card">
      <div className="p2-co-head">
        <span className="ci-co-avatar" aria-hidden="true">
          <Building2 size={15} strokeWidth={1.8} />
        </span>
        <b className="nm" title={name}>
          {name}
        </b>
      </div>
      <p>{ui.step >= 5 ? 'Mở tài liệu nào cũng được, không cần theo thứ tự' : sub}</p>
      <p className="p2-mt3">{line}</p>
    </div>
  );
}

function NavItem({ i }: { i: number }) {
  const { plan, ui, act } = usePlan2();
  const d = DOCS[i];
  const st = docState(plan, ui, i);
  const can = ui.step >= 5 || i === 3;
  const on = ui.step >= 5 ? ui.doc === i : i === 3;
  const w = warnReason(plan, ui, i);
  const hint = w ? `${d.name} — ${w}` : st.chip ? `${d.name} — ${st.chip.text}` : d.name;
  const DocIcon = DOC_ICONS[i] ?? LayoutDashboard;
  return (
    <button
      type="button"
      className={cx('p2-nav-i', on && 'on')}
      data-artifact-id={d.id}
      disabled={!can}
      aria-current={on ? 'page' : undefined}
      title={hint}
      onClick={() => act.openDoc(i)}
    >
      <DocIcon
        size={15}
        strokeWidth={1.75}
        className="ci-sb-ico ci-sb-doc-ico"
        aria-hidden="true"
      />
      <span className="t">{d.name}</span>
      {st.ring === 'warn' && (
        <CircleAlert
          size={13}
          strokeWidth={2}
          className="ci-sb-ico ci-sb-ico-work"
          aria-hidden="true"
        />
      )}
    </button>
  );
}

/** The left column: the company, the 11 documents in two groups, and the shortcuts below. */
export default function Sidebar() {
  const { plan, ui, act, host } = usePlan2();
  const [collapsed, setCollapsed] = useAtom(studioNavCollapsedAtom);
  const views = ui.step >= 5 ? 4 : Number(ui.step === 4);
  const sheets = ui.step >= 5 ? 7 : 0;
  const collapseLabel = collapsed ? 'Mở rộng thanh bên (Ctrl+B)' : 'Thu gọn thanh bên (Ctrl+B)';
  const openSources = () => {
    if (ui.step >= 5) {
      act.openDoc(3);
      return;
    }
    act.set({ drawer: false, pane: 'doc' });
  };
  return (
    <aside
      className={cx('p2-side', ui.drawer && 'open')}
      data-collapsed={collapsed ? 'true' : undefined}
      aria-label="Tài liệu"
    >
      <div className="p2-side-h">
        <button
          type="button"
          className="ci-icon-btn ci-sb-collapse p2-sb-collapse"
          aria-expanded={!collapsed}
          aria-label={collapseLabel}
          title={collapseLabel}
          onClick={() => setCollapsed((v) => !v)}
        >
          {collapsed ? (
            <PanelLeftOpen size={15} aria-hidden="true" />
          ) : (
            <PanelLeftClose size={15} aria-hidden="true" />
          )}
        </button>
        <span className="p2-logo" aria-hidden="true">
          <BookMarked size={13} strokeWidth={2.1} />
        </span>
        <span className="p2-brand">Sổ Điều Hành</span>
        <button
          type="button"
          className="p2-ico p2-only-m"
          aria-label="Đóng danh sách tài liệu"
          onClick={() => act.set({ drawer: false })}
        >
          <X className="p2-i" aria-hidden="true" />
        </button>
      </div>
      <CompanyCard />
      <div className="p2-full-div" />
      <nav className="p2-side-nav" aria-label="11 tài liệu">
        <div className="p2-nav-l">
          <span className="ci-sb-group-lbl">
            <Compass size={13} strokeWidth={1.85} aria-hidden="true" />
            <span>Góc nhìn điều hành</span>
          </span>
          <span>{views}/4</span>
        </div>
        {[0, 1, 2, 3].map((i) => (
          <NavItem key={i} i={i} />
        ))}
        <div className="p2-nav-l">
          <span className="ci-sb-group-lbl">
            <BookOpen size={13} strokeWidth={1.85} aria-hidden="true" />
            <span>Kế hoạch năm (7 bảng)</span>
          </span>
          <span>{sheets}/7</span>
        </div>
        {[4, 5, 6, 7, 8, 9, 10].map((i) => (
          <NavItem key={i} i={i} />
        ))}
      </nav>
      <div className="p2-side-f">
        <button
          type="button"
          className="p2-btn"
          title={`${plan.company.numbers.length} thông tin gốc`}
          aria-label={`${plan.company.numbers.length} thông tin gốc`}
          onClick={openSources}
        >
          <SlidersHorizontal size={15} strokeWidth={1.75} aria-hidden="true" />
          <span>{plan.company.numbers.length} thông tin gốc</span>
        </button>
        <button
          type="button"
          className="p2-btn"
          title="Sổ sách"
          aria-label="Sổ sách"
          onClick={host.onBooks}
        >
          <FileSpreadsheet size={15} strokeWidth={1.75} aria-hidden="true" />
          <span>Sổ sách</span>
        </button>
        <button
          type="button"
          className="p2-btn"
          title="Tạo mới"
          aria-label="Tạo mới"
          onClick={host.onNew}
        >
          <Plus size={15} strokeWidth={1.75} aria-hidden="true" />
          <span>Tạo mới</span>
        </button>
      </div>
    </aside>
  );
}
