import { X } from 'lucide-react';
import { docState, estIdx, typedN, warnReason } from './model';
import { usePlan2 } from './context';
import { DOCS, cx } from './labels';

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
      <b className="nm">{name}</b>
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
  return (
    <button
      type="button"
      className={cx('p2-nav-i', on && 'on')}
      data-artifact-id={d.id}
      disabled={!can}
      aria-current={on ? 'page' : undefined}
      title={w ? `${d.name}: ${w}` : d.name}
      onClick={() => act.openDoc(i)}
    >
      <span className={`p2-ring ${st.ring}`} aria-hidden="true" />
      <span className="t">{d.name}</span>
      {st.chip && <span className={`p2-chip ${st.chip.tone}`}>{st.chip.text}</span>}
    </button>
  );
}

/** The left column: the company, the 11 documents in two groups, and the shortcuts below. */
export default function Sidebar() {
  const { plan, ui, act, host } = usePlan2();
  const views = ui.step >= 5 ? 4 : Number(ui.step === 4);
  const sheets = ui.step >= 5 ? 7 : 0;
  const openSources = () => {
    if (ui.step >= 5) {
      act.openDoc(3);
      return;
    }
    act.set({ drawer: false, pane: 'doc' });
  };
  return (
    <aside className={cx('p2-side', ui.drawer && 'open')} aria-label="Tài liệu">
      <div className="p2-side-h">
        <span className="p2-logo" aria-hidden="true">
          S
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
          Góc nhìn điều hành<span>{views}/4</span>
        </div>
        {[0, 1, 2, 3].map((i) => (
          <NavItem key={i} i={i} />
        ))}
        <div className="p2-nav-l">
          Kế hoạch năm (7 bảng)<span>{sheets}/7</span>
        </div>
        {[4, 5, 6, 7, 8, 9, 10].map((i) => (
          <NavItem key={i} i={i} />
        ))}
      </nav>
      <div className="p2-side-f">
        <button type="button" className="p2-btn" onClick={openSources}>
          {plan.company.numbers.length} thông tin gốc
        </button>
        <button type="button" className="p2-btn" onClick={host.onBooks}>
          Sổ sách
        </button>
        <button type="button" className="p2-btn" onClick={host.onNew}>
          + Mới
        </button>
      </div>
    </aside>
  );
}
