import { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { aop } from 'librechat-data-provider';
import type { FormEvent } from 'react';
import type { ScenarioColumn } from './model';
import { isComposing } from '../intake/parts';
import {
  CardsTable,
  FoundTable,
  GapBlock,
  KpiTiles,
  NaCard,
  PlanTop,
  ScenTable,
  Sliders,
  SourcesCard,
  SwitchesCard,
  ThTable,
} from './blocks';
import { Bullets, Card, LegendSrc, PillState, SrcText, Table, Tag } from './parts';
import { cashLow, scenValue, splitBridge, thSafe, typedN } from './model';
import { CapRows, CashChart, CashTable, Waterfall } from './charts';
import { CAL_SUBS, SCEN, cx, fmt, lowerFirst } from './labels';
import { usePlan2 } from './context';

/** Step 2: what the advisor has found so far, and the inputs filling in. */
export function ResearchDoc() {
  const { plan } = usePlan2();
  return (
    <>
      <Card
        title="Em đã tìm thấy"
        sub={`${plan.company.research.found.length} điều, mới nhất ở cuối`}
      >
        <FoundTable />
      </Card>
      <SourcesCard mode="research" />
    </>
  );
}

/** Step 3: the confirmation sheet. */
export function SheetDoc() {
  const { plan } = usePlan2();
  const { questions, threshold } = plan.company;
  return (
    <>
      <LegendSrc />
      <SwitchesCard editable />
      <SourcesCard mode="sheet" />
      <NaCard />
      <Card title="Sau bảng này" sub="hỏi ở khung trò chuyện">
        <p className="p2-lead">
          Em hỏi tiếp {questions.length} câu chỉ anh/chị biết, rồi 1 ngưỡng tiền em đề xuất sẵn,
          anh/chị chỉ bấm:
        </p>
        <ul className="p2-bul">
          {questions.map((q) => (
            <li key={q.id}>{q.question}</li>
          ))}
          <li>Tiền không nên xuống dưới bao nhiêu? Em đề xuất {threshold.value}.</li>
        </ul>
      </Card>
    </>
  );
}

/** Step 4: the questions only the owner can answer, and what each one computes. */
export function QuestionsDoc() {
  const { plan, ui } = usePlan2();
  const { questions, threshold } = plan.company;
  return (
    <>
      <Card title="Câu chỉ anh/chị biết" sub="web và khảo sát ngành không có những số này">
        <div className="p2-tw">
          <table className="p2-t">
            <thead>
              <tr>
                <th scope="col">Câu</th>
                <th scope="col">Trả lời</th>
                <th scope="col">Em dùng để tính</th>
              </tr>
            </thead>
            <tbody>
              {questions.map((q, i) => {
                const a = ui.ans[i];
                let cell;
                if (i < ui.q) {
                  cell = a == null ? <PillState state="wait">Để sau</PillState> : <b>{a}</b>;
                } else if (i === ui.q) {
                  cell = <PillState state="na">Đang hỏi</PillState>;
                } else {
                  cell = <span className="p2-mut">Chưa hỏi</span>;
                }
                return (
                  <tr key={q.id}>
                    <td>{q.question}</td>
                    <td>{cell}</td>
                    <td className="p2-mut">{q.computes}</td>
                  </tr>
                );
              })}
              <tr>
                <td>Tiền không nên xuống dưới bao nhiêu?</td>
                <td>
                  {ui.q >= questions.length ? (
                    <PillState state="na">Đang hỏi</PillState>
                  ) : (
                    <span className="p2-mut">Em đề xuất {threshold.value}</span>
                  )}
                </td>
                <td className="p2-mut">Ngưỡng đỏ của bảng tiền 12 tháng.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>
      <SourcesCard mode="plan" />
      <SwitchesCard editable={false} />
      <NaCard />
    </>
  );
}

function TodayDoc() {
  const { plan } = usePlan2();
  const p = plan.company.plan;
  return (
    <>
      <PlanTop />
      <section className="p2-big">
        <h2>{p.gap.title}</h2>
        <GapBlock />
      </section>
      <KpiTiles />
      <div className="p2-two">
        <Card title="Vì sao ra con số này">
          <ul className="p2-bul">
            <li>{p.fromTo}</li>
            <li>{p.cardCap}</li>
            <li>3 rủi ro lớn: {p.risks.join(' ')}</li>
            <li>Nhịp điều hành: {p.rhythm}</li>
          </ul>
          <div className="p2-mt14">
            <ThTable />
          </div>
        </Card>
        <Card title="Thử đổi giả định">
          <Sliders />
        </Card>
      </div>
      <Card title="Các thẻ thay đổi năm 2027" sub="bấm một thẻ để xem đủ 12 ô">
        <CardsTable />
      </Card>
      <LegendSrc />
    </>
  );
}

function MarketDoc() {
  const { plan, ui } = usePlan2();
  const p = plan.company.plan;
  const x = plan.extra;
  const market = x.market.map((r, i) =>
    i === 2
      ? {
          ...r,
          note: ui.gap === 1 ? 'anh/chị đã chọn ở trang Hôm nay' : 'em đề xuất, chờ anh/chị chọn',
          source: (ui.gap === 1 ? 'Chon' : 'Tinh') as aop.plan2.SourceTag,
        }
      : r,
  );
  return (
    <>
      <PlanTop />
      <div className="p2-kpis">
        {market.map((m, i) => (
          <div className="p2-kpi" key={i}>
            <div className="l">
              <span>{m.label}</span>
              <Tag src={m.source} />
            </div>
            <div className="v">{m.value}</div>
            <div className="s">{m.note}</div>
          </div>
        ))}
      </div>
      <Card
        title="Căn cứ: đích có thực tế không"
        aside={
          p.basisOk ? (
            <PillState state="ok" tick>
              Đạt: phần tăng nào cũng có thẻ đứng sau
            </PillState>
          ) : undefined
        }
      >
        <ul className="p2-bul">
          {p.basis.map((b, i) => (
            <li key={i}>
              {b.text} <Tag src={b.source} />
            </li>
          ))}
        </ul>
      </Card>
      <Card title="Em đã đọc gì" sub={x.done}>
        <FoundTable />
      </Card>
    </>
  );
}

function LeakDoc() {
  const { plan, act } = usePlan2();
  const p = plan.company.plan;
  const k = p.cards.find((c) => c.n === plan.extra.leakCard);
  return (
    <>
      <PlanTop />
      {k && (
        <section className="p2-big">
          <h2>
            Chỗ rò lớn nhất · Thẻ {k.n}. {k.name}
          </h2>
          <p>
            <SrcText text={k.detail.why} />
          </p>
          {k.detail.weigh[0] && (
            <p>
              <b className="p2-ink">{k.detail.weigh[0]}</b>
            </p>
          )}
          <div className="p2-row">
            <button type="button" className="p2-btn pri" onClick={() => act.openCard(k.n)}>
              Mở thẻ {k.n}
            </button>
            <span className="p2-mut p2-small">
              Người dẫn: {k.lead} · Tiền: {k.money} · Đích: {k.goal}
            </span>
          </div>
        </section>
      )}
      <Card title="Số giữ nhịp" sub="không cần thẻ riêng, nhưng tụt là rò tiền">
        <p className="p2-lead">Trưởng phòng báo mỗi tuần. Số nào chạm đích là vào họp tháng.</p>
        <div className="p2-tw">
          <table className="p2-t">
            <thead>
              <tr>
                <th scope="col">Phòng</th>
                <th scope="col">Số cần giữ</th>
                <th scope="col" className="n">
                  Hiện tại
                </th>
                <th scope="col">Nguồn</th>
                <th scope="col">Đích 2027</th>
              </tr>
            </thead>
            <tbody>
              {p.keep.map((r, i) => (
                <tr key={i}>
                  <td className="nw">{r.dept}</td>
                  <td>{r.what}</td>
                  <td className="n">{r.now}</td>
                  <td>
                    <Tag src={r.source} />
                  </td>
                  <td>{r.target}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

function DataDoc() {
  const { plan, ui } = usePlan2();
  const p = plan.company.plan;
  const { questions, threshold } = plan.company;
  return (
    <>
      <PlanTop />
      <div className="p2-sumcard">
        <b>Tóm tắt nhanh tình hình hiện tại:</b>
        <ul>
          {p.kpis.map((k, i) => (
            <li key={i}>
              {k.label}: {k.value} ({k.sub})
            </li>
          ))}
          <li>{p.fromTo}</li>
        </ul>
      </div>
      <LegendSrc />
      <SourcesCard mode="plan" />
      <Card title="Câu anh/chị đã trả lời" sub={`gõ ${typedN(ui)} câu · tối đa 6`}>
        <div className="p2-tw">
          <table className="p2-t">
            <thead>
              <tr>
                <th scope="col">Câu</th>
                <th scope="col">Trả lời</th>
                <th scope="col">Cách</th>
                <th scope="col">Em dùng để tính</th>
              </tr>
            </thead>
            <tbody>
              {questions.map((q, i) => {
                const how = ui.how[i];
                return (
                  <tr key={q.id}>
                    <td>{q.question}</td>
                    <td>
                      {ui.ans[i] != null && <b>{ui.ans[i]}</b>}
                      {ui.ans[i] == null && how === 'skip' && (
                        <PillState state="wait">Để sau</PillState>
                      )}
                      {ui.ans[i] == null && how !== 'skip' && (
                        <span className="p2-mut">Chưa trả lời</span>
                      )}
                    </td>
                    <td className="nw">{HOW_SAID[how ?? ''] ?? 'chưa'}</td>
                    <td className="p2-mut">{q.computes}</td>
                  </tr>
                );
              })}
              <tr>
                <td>Tiền không nên xuống dưới bao nhiêu?</td>
                <td>
                  <b>{ui.thVal ?? threshold.value}</b>
                  {!ui.thVal && !ui.thHow && <span className="note">app đề xuất</span>}
                </td>
                <td className="nw">{HOW_SAID[ui.thHow ?? ''] ?? 'chưa'}</td>
                <td className="p2-mut">Ngưỡng đỏ của bảng tiền 12 tháng.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>
      <SwitchesCard editable={false} />
      <NaCard />
      {p.assume.length > 0 && (
        <Card title="Giả định đang dùng">
          <div className="p2-chips">
            {p.assume.map((a, i) => (
              <span key={i} className="p2-cpill static">
                {a.text} <Tag src={a.source} />
              </span>
            ))}
          </div>
        </Card>
      )}
      {p.pending.length > 0 && (
        <Card title="Câu còn chờ" sub="hỏi khi anh/chị mở đúng thẻ, không hỏi dồn">
          <Bullets items={p.pending} />
        </Card>
      )}
    </>
  );
}

function ChannelsDoc() {
  const { plan } = usePlan2();
  const p = plan.company.plan;
  const unit = lowerFirst(p.chanHead[0] ?? '');
  const num = (s?: string) => parseFloat((s ?? '').replace('−', '-').replace(',', '.')) || 0;
  const bars = p.bridge.filter((r) => r.length >= 3);
  const max = Math.max(1, ...bars.map((r) => num(r[r.length - 1])));
  return (
    <>
      <PlanTop />
      <Card title={`Đích theo ${unit} và quý`} sub="tỷ đồng">
        <Table head={p.chanHead} rows={p.chan} total={p.chanTot} />
        {p.chanNote && <p className="p2-lead p2-mt10x">{p.chanNote}</p>}
      </Card>
      <Card title={`Phần tăng của từng ${unit}`} sub="2027, tỷ đồng">
        <div className="p2-share">
          {bars.map((r, i) => {
            const base = num(r[r.length - 3]);
            const tot = num(r[r.length - 1]);
            const add = Math.max(0, tot - base);
            return (
              <div className="p2-share-r" key={i}>
                <span>{r[0]}</span>
                <span className="p2-trk">
                  <i style={{ width: `${(base / max) * 100}%` }} />
                  <i
                    className="add"
                    style={{ left: `${(base / max) * 100}%`, width: `${(add / max) * 100}%` }}
                  />
                </span>
                <span className="num p2-right">
                  {r[r.length - 1]}
                  {add > 0 && <span className="p2-mut"> (+{fmt(add)})</span>}
                </span>
              </div>
            );
          })}
        </div>
        <div className="p2-legend">
          <span>
            <i className="lg-ink2" />
            nền 2027
          </span>
          <span>
            <i className="lg-blue" />
            thêm nhờ thẻ
          </span>
        </div>
      </Card>
    </>
  );
}

function BridgeDoc() {
  const { plan, ui, act } = usePlan2();
  const p = plan.company.plan;
  const x = plan.extra;
  return (
    <>
      <PlanTop />
      {ui.gap !== 1 && (
        <div className="p2-banner" role="note">
          <b>{ui.gap === 2 ? 'Anh/chị giữ đích riêng:' : 'Cần anh/chị chọn:'}</b>{' '}
          {ui.gap === 2 ? x.pickedKeep : p.gap.title}
          {ui.gap !== 2 && (
            <div className="p2-chips">
              {x.pick.map((t) => (
                <button
                  key={t}
                  type="button"
                  className="p2-btn sm pill"
                  onClick={() => act.chip(t)}
                >
                  {t}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <Card title="Từ năm nay tới đích" sub="tỷ đồng">
        <Waterfall fall={p.fall} />
      </Card>
      <Card title={`Cầu khoảng hở theo ${lowerFirst(p.bridgeHead[0] ?? '')}`} sub="tỷ đồng">
        <Table head={p.bridgeHead} rows={p.bridge} total={p.bridgeTot} />
        <Bullets items={p.bridgeSrc} className="p2-bul p2-small p2-mt10" />
      </Card>
    </>
  );
}

function CapDoc() {
  const { plan } = usePlan2();
  const p = plan.company.plan;
  return (
    <>
      <PlanTop />
      <Card title={p.capTitle}>
        <CapRows cap={p.cap} />
        {p.capNote && <p className="p2-lead p2-mt12x">{p.capNote}</p>}
      </Card>
      <Card title="3 kịch bản" sub="tỷ đồng · đổi kịch bản ở thanh trên là cả 11 tài liệu đổi theo">
        <ScenTable />
        <Bullets items={p.scenHow} className="p2-bul p2-small p2-mt10" />
      </Card>
      <Card title="Nếu đi theo kịch bản thận trọng">
        <p className="p2-lead">Em ghi sẵn để lúc gấp không phải nghĩ:</p>
        <Bullets items={p.plays} />
      </Card>
    </>
  );
}

const FIELD_NAMES = [
  'Tên',
  'Vì sao',
  'Đã cân',
  'Người dẫn',
  'Tiền',
  'Đo bằng',
  'Mốc',
  'Xong là',
  'Dừng nếu',
  'Phụ thuộc',
  'Rủi ro chính',
  'App tính',
];

function CardView({ card }: { card: aop.plan2.ChangeCard }) {
  const { act } = usePlan2();
  const f = card.detail;
  const values = [
    card.name,
    <SrcText key="why" text={f.why} />,
    <Bullets key="weigh" items={f.weigh} className="" />,
    f.lead,
    <>
      <b>{f.moneyTotal}</b>
      <Bullets items={f.money} className="" />
    </>,
    <Bullets key="measure" items={f.measure} className="" />,
    <div className="p2-tw" key="ms">
      <table className="p2-t">
        <thead>
          <tr>
            <th scope="col">Ngày</th>
            <th scope="col">Đầu ra</th>
            <th scope="col">Xong là</th>
          </tr>
        </thead>
        <tbody>
          {f.milestones.map((m, i) => (
            <tr key={i}>
              <td className="n">{m.date}</td>
              <td className={m.gate ? 'gate' : undefined}>{m.output}</td>
              <td>{m.done}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>,
    f.done,
    f.stop,
    <SrcText key="dep" text={f.dependency} />,
    f.risk,
    <>
      {f.calc} <Tag src="Tinh" />
    </>,
  ];
  return (
    <>
      <button type="button" className="p2-btn sm p2-back" onClick={() => act.set({ card: 0 })}>
        <ArrowLeft className="p2-i" aria-hidden="true" /> Tất cả thẻ
      </button>
      <Card
        title={`Thẻ ${card.n}. ${card.name}`}
        aside={<PillState state={card.status.state}>{card.status.label}</PillState>}
      >
        <div className="p2-row p2-card-meta">
          <span>
            Người dẫn: <b>{card.lead}</b>
          </span>
          <span>
            Tiền: <b>{card.money}</b>
          </span>
          <span>
            Đích: <b>{card.goal}</b>
          </span>
          <span>
            Hạn: <b>{card.due}</b>
          </span>
        </div>
        <div className="p2-fields">
          {FIELD_NAMES.map((name, i) => (
            <div className="p2-field" key={name}>
              <div className="fk">
                {name}
                <span>ô {i + 1}</span>
              </div>
              <div className="fv">{values[i]}</div>
            </div>
          ))}
        </div>
      </Card>
      {f.ask && f.ask.length > 0 && <CardAsk questions={f.ask} />}
      {f.weekly.length > 0 && (
        <Card title="Câu hỏi tuần cho người dẫn" sub="trả lời trong 5 phút mỗi thứ Hai">
          <Bullets items={f.weekly} />
        </Card>
      )}
    </>
  );
}

const HOW_SAID: Partial<Record<string, string>> = { tap: 'bấm', type: 'gõ' };

function CardAsk({ questions }: { questions: aop.plan2.Plan2Question[] }) {
  const { host } = usePlan2();
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [why, setWhy] = useState<Record<string, string>>({});
  const answer = host.onCardAnswer;
  const send = answer
    ? (id: string, value: string) => {
        const reason = answer(id, value);
        setWhy((all) => ({ ...all, [id]: reason ?? '' }));
      }
    : undefined;
  return (
    <Card title="Thẻ này cần anh/chị trả lời" sub="trả lời xong, em tính lại cả 11 tài liệu">
      {questions.map((q) => {
        const value = typed[q.id] ?? '';
        const save = (e: FormEvent) => {
          e.preventDefault();
          if (send && value.trim()) {
            send(q.id, value.trim());
          }
        };
        return (
          <div className="p2-msg" key={q.id}>
            <div className="p2-q-t" id={`p2-card-q-${q.id}`}>
              {q.question}
            </div>
            {q.why && <div className="p2-q-why">{q.why}</div>}
            {(why[q.id] || q.answer) && (
              <div className="p2-q-note" role="status">
                {why[q.id] ||
                  `Em chưa đọc được “${q.answer}”. Anh/chị gõ lại một con số, hoặc bấm “Chưa biết”.`}
              </div>
            )}
            {send && q.chips.length > 0 && (
              <div className="p2-chips">
                {q.chips.map((ch) => (
                  <button
                    type="button"
                    key={ch}
                    className="p2-cpill"
                    onClick={() => send(q.id, ch)}
                  >
                    {ch}
                  </button>
                ))}
              </div>
            )}
            {send && !q.tapOnly && (
              <form className="p2-q-form" onSubmit={save}>
                <input
                  value={value}
                  onChange={(e) => setTyped({ ...typed, [q.id]: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && isComposing(e)) {
                      e.preventDefault();
                    }
                  }}
                  placeholder={q.example ? `Ví dụ ${q.example}` : undefined}
                  aria-labelledby={`p2-card-q-${q.id}`}
                  autoComplete="off"
                />
                <button type="submit" className="p2-btn pri">
                  Lưu
                </button>
              </form>
            )}
          </div>
        );
      })}
      {!send && <div className="p2-q-note">Trả lời ở khung trò chuyện, em tính lại thẻ này.</div>}
    </Card>
  );
}

function DeptCard() {
  const { plan } = usePlan2();
  const d = plan.company.plan.dept;
  const rows: Array<[string, React.ReactNode]> = [
    ['Đích', d.goal],
    ['Dẫn', d.lead],
    ['Góp sức', d.help],
    ['Số phải giữ', <Bullets key="keep" items={d.keep} className="" />],
  ];
  if (d.people) {
    rows.push(['Người', d.people]);
  }
  if (d.cost) {
    rows.push(['Chi phí', <SrcText key="cost" text={d.cost} />]);
  }
  rows.push([
    'Câu hỏi tuần',
    <>
      <Bullets items={d.week} className="" />
      <span className="p2-mut p2-small">
        Trả lời trong 5 phút mỗi thứ Hai. Không phải theo dõi việc.
      </span>
    </>,
  ]);
  return (
    <Card title={d.name} sub="trang này gửi trưởng phòng">
      <div className="p2-fields">
        {rows.map(([k, v]) => (
          <div className="p2-field" key={k}>
            <div className="fk">{k}</div>
            <div className="fv">{v}</div>
          </div>
        ))}
      </div>
    </Card>
  );
}

function MeetCard() {
  const { plan } = usePlan2();
  const m = plan.company.plan.meet;
  return (
    <Card title={`Họp tháng · mẫu ${m.month}`} sub="ngày 10 hằng tháng · chỉ bàn dòng vàng và đỏ">
      <div className="p2-tw">
        <table className="p2-t">
          <thead>
            <tr>
              <th scope="col">Dòng</th>
              <th scope="col" className="n">
                Kế hoạch
              </th>
              <th scope="col" className="n">
                Thực tế
              </th>
              <th scope="col">Trạng thái</th>
            </tr>
          </thead>
          <tbody>
            {m.rows.map((r, i) => (
              <tr key={i}>
                <td>{r.label}</td>
                <td className="n">{r.plan}</td>
                <td className="n">{r.actual}</td>
                <td>
                  <PillState state={r.state}>{r.stateLabel}</PillState>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {m.asks.length > 0 && (
        <div className="p2-mt12">
          <b className="p2-small">Cần anh/chị quyết trong họp</b>
          <ul className="p2-bul p2-mt4">
            {m.asks.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

function CalDoc() {
  const { plan, ui, act } = usePlan2();
  const p = plan.company.plan;
  const open = ui.card ? p.cards.find((c) => c.n === ui.card) : undefined;
  if (open) {
    return (
      <>
        <PlanTop />
        <CardView card={open} />
      </>
    );
  }
  return (
    <>
      <PlanTop />
      <div className="p2-seg sm" role="tablist" aria-label="Phần của lịch">
        {CAL_SUBS.map((s, k) => (
          <button
            key={s}
            type="button"
            role="tab"
            aria-selected={ui.sub === k}
            className={ui.sub === k ? 'on' : undefined}
            onClick={() => act.set({ sub: k })}
          >
            {s}
          </button>
        ))}
      </div>
      {ui.sub === 0 && (
        <Card title="Thẻ thay đổi năm 2027" sub={p.cardCap}>
          <p className="p2-lead">
            Mỗi thẻ đủ 12 ô: tên, vì sao, đã cân, người dẫn, tiền, đo bằng gì, mốc, xong là gì, dừng
            nếu, phụ thuộc, rủi ro, app tính. Bấm một thẻ để mở.
          </p>
          <CardsTable />
        </Card>
      )}
      {ui.sub === 1 && (
        <Card title="Lịch 12 tháng" sub={p.rhythm}>
          <div className="p2-cal">
            {p.cal.map((m, i) => (
              <div key={i} className={cx('p2-cal-m', m.big && 'b')}>
                <b>Tháng {m.month}</b>
                {m.text}
              </div>
            ))}
          </div>
        </Card>
      )}
      {ui.sub === 2 && <DeptCard />}
      {ui.sub === 3 && <MeetCard />}
    </>
  );
}

function BudgetDoc() {
  const { plan } = usePlan2();
  const p = plan.company.plan;
  const budget = p.budget.map((r) => [r.item, r.recurring, r.capex]);
  const bt = p.budgetTot;
  const people = p.people.map((r) => [r.dept, r.now, r.next, r.reason]);
  const pt = p.peopleTot;
  return (
    <>
      <PlanTop />
      <Card title="Ngân sách 2027" sub={`tỷ đồng · ${p.cardCap}`}>
        <Table
          head={['Khoản', 'Chi thường xuyên', 'Mua tài sản']}
          rows={budget}
          total={[bt.item, bt.recurring, bt.capex]}
          numIdx={[1, 2]}
        />
      </Card>
      <Card title="Người theo bộ phận">
        <Table
          head={['Bộ phận', '2026', '2027', 'Tuyển thêm cho']}
          rows={people}
          total={[pt.dept, pt.now, pt.next, pt.reason]}
          numIdx={[1, 2]}
        />
      </Card>
    </>
  );
}

function CashBridge({ lines }: { lines: string[] }) {
  return (
    <div className="p2-cbridge">
      {lines.map((s, i) => {
        const { label, value } = splitBridge(s);
        const edge = i === 0 || i === lines.length - 1;
        let cls = '';
        if (value.startsWith('+')) {
          cls = 'pos';
        } else if (value.startsWith('−') || value.startsWith('-')) {
          cls = 'neg';
        }
        return (
          <div key={i} className={edge ? 'e' : undefined}>
            <span>{label}</span>
            <b className={`num ${cls}`}>{value}</b>
          </div>
        );
      })}
    </div>
  );
}

function CashDoc() {
  const { plan } = usePlan2();
  const p = plan.company.plan;
  const pl = p.pl.map((r) => [r.name, r.now, r.next]);
  const hasCash = p.cash.free.length > 1;
  return (
    <>
      <PlanTop />
      {!hasCash && (
        <Card title={p.cashTitle}>
          <p className="p2-lead p2-m0">
            {p.cashBridge[0] ?? 'Chưa có số tiền hiện có nên em chưa vẽ được tiền từng tháng.'}
          </p>
        </Card>
      )}
      {hasCash && (
        <Card title={p.cashTitle} sub={`kịch bản chuẩn · thấp nhất ${cashLow(p.cash)}`}>
          <CashChart cash={p.cash} />
          {p.cash.acct && (
            <div className="p2-legend">
              <span>
                <i className="lg-mut2" />
                tiền trong tài khoản
              </span>
              <span>
                <i className="lg-ink" />
                tiền rảnh
              </span>
              <span>
                <i className="lg-prepaid" />
                tiền khách trả trước, không dùng để chi
              </span>
            </div>
          )}
        </Card>
      )}
      <div className="p2-two">
        <Card title="Lãi lỗ" sub="tỷ đồng">
          <Table
            head={['', '2026', '2027']}
            rows={pl}
            total={[p.plTot.name, p.plTot.now, p.plTot.next]}
          />
        </Card>
        {hasCash && (
          <Card title="Từ tiền đầu năm tới cuối năm">
            <CashBridge lines={p.cashBridge} />
          </Card>
        )}
      </div>
      {hasCash && (
        <Card title="Tiền từng tháng" sub="tỷ đồng">
          <CashTable cash={p.cash} />
        </Card>
      )}
    </>
  );
}

function RiskDoc() {
  const { plan, ui } = usePlan2();
  const p = plan.company.plan;
  const low = p.scen[2];
  const bad = p.scenBad >= 0 && low ? scenValue(low, p.scenBad as ScenarioColumn) : '';
  return (
    <>
      <PlanTop />
      <Card title="5 ngưỡng app canh hằng tháng" sub={`${thSafe(plan, ui)}/5 an toàn`}>
        <ThTable full />
      </Card>
      <Card title="3 rủi ro lớn">
        <div className="p2-tw">
          <table className="p2-t">
            <thead>
              <tr>
                <th scope="col">Rủi ro</th>
                <th scope="col">Mất bao nhiêu</th>
                <th scope="col">Cách chặn</th>
                <th scope="col">Ai canh, dấu hiệu</th>
              </tr>
            </thead>
            <tbody>
              {p.riskTable.map((r, i) => (
                <tr key={i}>
                  <td>
                    <b>{r.risk}</b>
                  </td>
                  <td>{r.loss}</td>
                  <td>{r.block}</td>
                  <td>{r.watch}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {p.riskNote && <p className="p2-lead p2-mt10x">{p.riskNote}</p>}
      </Card>
      {bad && low && (
        <div className="p2-banner bad" role="note">
          <b>Kịch bản {SCEN[p.scenBad].toLowerCase()}:</b> {lowerFirst(low.name)} còn {bad} tỷ, dưới
          ngưỡng {fmt(plan.extra.threshold)}. Em đã ghi sẵn:
          <Bullets items={p.plays} className="p2-bul p2-ink" />
        </div>
      )}
      {!bad && p.plays.length > 0 && (
        <Card title="Nếu tiền xuống gần ngưỡng">
          <p className="p2-lead">
            Cả ba kịch bản tiền đều trên ngưỡng {fmt(plan.extra.threshold)} tỷ. Em vẫn ghi sẵn để
            lúc gấp không phải nghĩ:
          </p>
          <Bullets items={p.plays} />
        </Card>
      )}
    </>
  );
}

const DOC_BODIES = [
  TodayDoc,
  MarketDoc,
  LeakDoc,
  DataDoc,
  ChannelsDoc,
  BridgeDoc,
  CapDoc,
  CalDoc,
  BudgetDoc,
  CashDoc,
  RiskDoc,
];

/** The body of one of the 11 documents, by its index in `DOCS`. */
export function DocBody({ doc }: { doc: number }) {
  const Body = DOC_BODIES[doc] ?? TodayDoc;
  return <Body />;
}
