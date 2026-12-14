import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Clock,
  FileText,
  Globe,
  Table2,
  TrendingUp,
  ScrollText,
} from 'lucide-react';
import type { FormEvent, ReactNode } from 'react';
import { BAR_L, DOCS, SRC_SHORT } from './labels';
import { flagIdx, srcCounts, typedN } from './model';
import { isComposing } from '../intake/parts';
import { AdvisorLabel } from './parts';
import { usePlan2 } from './context';
import { QuestionView } from './Question';

function Me({ children, small }: { children: ReactNode; small?: string }) {
  return (
    <div className="p2-me">
      {children}
      {small && <small>{small}</small>}
    </div>
  );
}

function ChatResearch() {
  const { plan, act } = usePlan2();
  const { site, research } = plan.company;
  const x = plan.extra;
  return (
    <>
      <Me>{site}</Me>
      <AdvisorLabel />
      <div className="p2-msg">
        <div className="p2-rs-t">Đang tìm hiểu {site} trên website và trên mạng</div>
        <div className="p2-rs-m">
          {[`Đã có ${x.have}`, x.time === 'chưa đo' ? '' : x.time].filter(Boolean).join(' · ')}
        </div>
        {research.steps.map((s, i) => {
          let icon = <Circle className="p2-i p2-rs-ic wait" aria-hidden="true" />;
          if (s.state === 'done') {
            icon = <CheckCircle2 className="p2-i p2-rs-ic done" aria-hidden="true" />;
          } else if (s.state === 'run') {
            icon = <Clock className="p2-i p2-rs-ic run" aria-hidden="true" />;
          }
          return (
            <div className="p2-rs-step" key={i}>
              {icon}
              <b>{s.name}</b>
              <span className="s">{s.note}</span>
            </div>
          );
        })}
        <div className="p2-eyebrow p2-mt8">Trang đang đọc</div>
        <div className="p2-reading">
          {research.reading.map((p, k) => (
            <div key={k}>
              {k === research.reading.length - 1 ? (
                <Globe className="p2-i" aria-hidden="true" />
              ) : (
                <FileText className="p2-i" aria-hidden="true" />
              )}
              <span>{p}</span>
            </div>
          ))}
        </div>
        <p className="p2-rs-note">
          Thường mất khoảng 5 phút; anh/chị có thể đọc phần đã xong trong lúc chờ. Đọc xong em chỉ
          hỏi những gì web và khảo sát ngành không có.
        </p>
        <div className="p2-bars">
          {BAR_L.map(([label, total], k) => {
            const v = x.bars[k] ?? 0;
            return (
              <div className="p2-bar-r" key={label}>
                <span>{label}</span>
                <span className="c">
                  {v}/{total}
                </span>
                <span className="trk">
                  <i style={{ width: `${(v / total) * 100}%` }} />
                </span>
              </div>
            );
          })}
        </div>
        <button type="button" className="p2-lnk p2-mt10" onClick={() => act.set({ step: 3 })}>
          Xem ngay bảng em đã điền
        </button>
      </div>
    </>
  );
}

function ChatConfirm() {
  const { plan, ui, act } = usePlan2();
  const { site, numbers, notApplicable } = plan.company;
  const fi = flagIdx(plan);
  return (
    <>
      <Me>{site}</Me>
      <AdvisorLabel />
      <div className="p2-msg">
        <p>Em đọc xong {plan.extra.done}.</p>
        <p>
          Em đã điền sẵn 6 công tắc cách công ty kiếm tiền và {numbers.length} thông tin gốc vào
          bảng xác nhận.
          {notApplicable.length > 0 &&
            ` ${notApplicable.length} dòng không hợp với công ty nên em tắt.`}
        </p>
      </div>
      <div className="p2-msg">
        <div className="p2-eyebrow">Tài liệu này cần anh/chị xác nhận</div>
        <div className="p2-q-t">Bảng em điền sẵn có đúng không?</div>
        <div className="p2-q-why">
          Bấm Đúng hoặc Sửa từng dòng, hoặc xác nhận cả bảng một lần.
          {fi >= 0 && ` Dòng “${numbers[fi].name}” đổi được kế hoạch, anh/chị xem kỹ.`}
        </div>
        <div className="p2-row p2-mb12">
          {srcCounts(plan, ui).map(([k, n]) => (
            <span key={k} className={`p2-tag t-${k}`}>
              {SRC_SHORT[k]} {n}
            </span>
          ))}
        </div>
        <div className="p2-chips">
          <button type="button" className="p2-btn pri" onClick={() => act.confirmSheet('all')}>
            Xác nhận cả bảng
          </button>
          <button type="button" className="p2-btn p2-only-m" onClick={() => act.setPane('doc')}>
            Mở bảng
          </button>
          <button type="button" className="p2-btn pill" onClick={() => act.confirmSheet('later')}>
            Để sau, tạm dùng số ước
          </button>
        </div>
        <div className="p2-q-count">
          <span>
            Đã xác nhận {ui.ok.length}/{numbers.length} dòng
          </span>
          <span>Cả bảng tính là 1 lần trả lời</span>
        </div>
      </div>
    </>
  );
}

function QuestionCard({ i }: { i: number }) {
  const { plan, ui, act } = usePlan2();
  const qs = plan.company.questions;
  const q = qs[i];
  return (
    <QuestionView
      q={q}
      index={i}
      total={qs.length}
      prefill={ui.ans[i] ?? (q.tapOnly ? '' : (q.answer ?? ''))}
      typed={typedN(ui)}
      left={`Còn ${qs.length - i} câu và 1 ngưỡng`}
      onAnswer={(value, how) => act.answer(value, how)}
    />
  );
}

function ThresholdCard() {
  const { plan, ui, act } = usePlan2();
  const t = plan.company.threshold;
  const [value, setValue] = useState(t.value);
  const thInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ui.thEdit) {
      thInput.current?.focus();
    }
  }, [ui.thEdit]);
  return (
    <div className="p2-msg">
      <div className="p2-eyebrow">Câu cuối · em đề xuất, anh/chị chỉ cần bấm</div>
      <div className="p2-q-t" id="p2-th-q">
        Tiền không nên xuống dưới bao nhiêu?
      </div>
      <div className="p2-q-why">
        Em đề xuất {t.value}, {t.why}. Tháng nào bảng tiền chạm mức này, app báo đỏ và gợi ý cách xử
        lý.
      </div>
      {ui.thEdit ? (
        <form
          className="p2-q-form"
          onSubmit={(e) => {
            e.preventDefault();
            act.finish(value);
          }}
        >
          <input
            ref={thInput}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && isComposing(e)) {
                e.preventDefault();
              }
            }}
            aria-labelledby="p2-th-q"
            autoComplete="off"
          />
          <button type="submit" className="p2-btn pri">
            Lưu
          </button>
        </form>
      ) : (
        <div className="p2-chips">
          <button type="button" className="p2-btn pri" onClick={() => act.finish()}>
            Đúng, {t.value}
          </button>
          <button type="button" className="p2-btn" onClick={() => act.set({ thEdit: true })}>
            Sửa
          </button>
        </div>
      )}
      <div className="p2-q-count">
        <span>Anh/chị đã gõ {typedN(ui)} câu · tối đa 6</span>
        <span>Bấm xong là em dựng 11 tài liệu</span>
      </div>
    </div>
  );
}

function ChatQuestions() {
  const { plan, ui } = usePlan2();
  const { questions, numbers } = plan.company;
  return (
    <>
      <Me small={`${ui.ok.length}/${numbers.length} dòng đã xác nhận`}>
        {ui.sheet === 'all' ? 'Xác nhận cả bảng' : 'Để sau, tạm dùng số ước'}
      </Me>
      <AdvisorLabel />
      <div className="p2-msg">
        <p>
          Còn {questions.length} câu chỉ anh/chị biết; web và khảo sát ngành không có. Em hỏi từng
          câu, câu nào chưa chắc thì bấm Để sau.
        </p>
      </div>
      {questions.slice(0, ui.q).map((q, i) => {
        const a = ui.ans[i];
        return (
          <div key={q.id}>
            <div className="p2-msg tight">
              <div className="p2-eyebrow">Câu {i + 1}</div>
              <div className="p2-q-done">{q.question}</div>
            </div>
            <Me>{a == null ? 'Để sau' : a}</Me>
            <div className="p2-msg small">
              {a == null
                ? 'Em tạm dùng số ước và ghi rõ trong các tài liệu.'
                : `Đã ghi. Em dùng để tính: ${q.computes}`}
            </div>
          </div>
        );
      })}
      {ui.q < questions.length ? <QuestionCard i={ui.q} /> : <ThresholdCard />}
    </>
  );
}

function Anchor({
  doc,
  icon,
  title,
  sub,
}: {
  doc: number;
  icon: ReactNode;
  title: string;
  sub: string;
}) {
  const { act } = usePlan2();
  return (
    <button type="button" className="p2-anchor" onClick={() => act.openDoc(doc)}>
      <span className="ic">{icon}</span>
      <span>
        <b>{title}</b>
        <span>{sub}</span>
      </span>
    </button>
  );
}

function BuiltMessage() {
  const { plan, ui } = usePlan2();
  const p = plan.company.plan;
  const revenue = p.kpis[0];
  const cash = p.kpis[3];
  return (
    <>
      <AdvisorLabel text="Quân sư kế hoạch" />
      <div className="p2-msg">
        <p>
          Em dựng xong 11 tài liệu từ bảng anh/chị xác nhận và {plan.company.questions.length} câu
          anh/chị trả lời. Anh/chị gõ {typedN(ui)} câu; phần còn lại em lấy từ web và khảo sát
          ngành.
        </p>
      </div>
      <Anchor
        doc={0}
        icon={<ScrollText className="p2-i" aria-hidden="true" />}
        title="Hôm nay: kế hoạch năm 2027 trên 1 trang"
        sub={[revenue ? `doanh thu ${revenue.value}` : '', `${p.cards.length} thẻ thay đổi`]
          .filter(Boolean)
          .join(' · ')}
      />
      <Anchor
        doc={7}
        icon={<Table2 className="p2-i" aria-hidden="true" />}
        title={DOCS[7].name}
        sub={`${p.cards.length} thẻ đủ 12 ô · mốc từng tháng · họp ngày 10`}
      />
      <Anchor
        doc={9}
        icon={<TrendingUp className="p2-i" aria-hidden="true" />}
        title={DOCS[9].name}
        sub={cash ? `${cash.label} ${cash.value} · ${cash.sub}` : p.cashTitle}
      />
    </>
  );
}

function ChatPlan() {
  const { plan, ui, act } = usePlan2();
  const p = plan.company.plan;
  const d = DOCS[ui.doc];
  const lines = p.chat[d.id] ?? [];
  const extra = ui.extra[ui.doc] ?? [];
  return (
    <>
      <AdvisorLabel text="Tài liệu này để làm gì" />
      <div className="p2-msg">{d.why}</div>
      {ui.doc === 0 && ui.built && <BuiltMessage />}
      {lines.length > 0 && <AdvisorLabel text="Quân sư kế hoạch" />}
      {lines.map((line, mi) => {
        const answered = ui.doc === 0 && mi === 0 && ui.gap !== 0;
        return (
          <div className="p2-msg" key={mi}>
            <p>{line.text}</p>
            {line.chips.length > 0 && !answered && (
              <div className="p2-chips">
                {line.chips.map((ch) => (
                  <button key={ch} type="button" className="p2-cpill" onClick={() => act.chip(ch)}>
                    {ch}
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}
      {ui.doc === 3 && p.pending.length > 0 && (
        <>
          <AdvisorLabel text="Quân sư kế hoạch" />
          <div className="p2-msg">
            <p>
              Còn {p.pending.length} câu em chưa hỏi. Em sẽ hỏi khi anh/chị mở đúng thẻ hoặc bảng
              liên quan, không hỏi dồn:
            </p>
            <ul>
              {p.pending.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          </div>
        </>
      )}
      {extra.map((m, i) =>
        m.who === 'me' ? (
          <Me key={i}>{m.text}</Me>
        ) : (
          <div key={i}>
            <AdvisorLabel text="Quân sư kế hoạch" />
            <div className="p2-msg">{m.text}</div>
          </div>
        ),
      )}
    </>
  );
}

/** The advisor column: one conversation per step, then one per document. */
export default function Chat() {
  const { plan, ui, host, act } = usePlan2();
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const bodyRef = useRef<HTMLDivElement>(null);
  const viewing = DOCS[ui.step >= 5 ? ui.doc : 3].name;
  const extraCount = (ui.extra[ui.doc] ?? []).length;

  useEffect(() => {
    const el = bodyRef.current;
    if (el && (ui.step === 4 || extraCount > 0)) {
      el.scrollTop = el.scrollHeight;
    }
  }, [ui.step, ui.q, extraCount]);

  useEffect(() => {
    const el = bodyRef.current;
    if (el && ui.step !== 4) {
      el.scrollTop = 0;
    }
  }, [ui.step, ui.doc]);

  const send = (e: FormEvent) => {
    e.preventDefault();
    const v = text.trim();
    if (!v) {
      return;
    }
    if (ui.step < 5) {
      setNote('Ở bước này em đang hỏi trong thẻ phía trên. Anh/chị trả lời ở đó nhé.');
      return;
    }
    setText('');
    setNote('');
    if (host.onAsk) {
      host.onAsk(v);
      return;
    }
    act.say(v);
  };

  let body: ReactNode;
  if (ui.step === 2) {
    body = <ChatResearch />;
  } else if (ui.step === 3) {
    body = <ChatConfirm />;
  } else if (ui.step === 4) {
    body = <ChatQuestions />;
  } else {
    body = <ChatPlan />;
  }

  return (
    <section className="p2-chat" aria-label="Quân sư">
      <div className="p2-chat-h">
        <span className="p2-qs-name">
          <span className="p2-dot" aria-hidden="true" />
          Quân sư
        </span>
        <span className="p2-viewing">Đang xem: {viewing}</span>
      </div>
      <div className="p2-chat-b" ref={bodyRef} role="log" data-company={plan.company.site}>
        {body}
      </div>
      <form className="p2-composer" onSubmit={send}>
        <input
          id="p2-composer-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && isComposing(e)) {
              e.preventDefault();
            }
          }}
          placeholder="Nhắn đổi giả định (vd: thu tiền 40 ngày)"
          aria-label="Nhắn cho quân sư"
          autoComplete="off"
        />
        <button type="submit" className="p2-btn pri">
          Gửi
        </button>
      </form>
      {note && (
        <p className="p2-composer-note" role="status">
          {note}
        </p>
      )}
    </section>
  );
}
