import { useEffect, useRef, useState } from 'react';
import { aop } from 'librechat-data-provider';
import {
  MessageSquare,
  SlidersHorizontal,
  Sparkles,
  Upload,
  X,
  CheckCircle2,
  Info,
} from 'lucide-react';
import type { FormEvent, ReactNode } from 'react';
import type { DiffTone } from './state';
import { isComposing } from '../intake/parts';
import {
  cashMinNow,
  hasCash,
  estIdx,
  estimateNames,
  flagIdx,
  profitMoved,
  profitNow,
  scenValue,
  skipped,
  srcOf,
  thRows,
  valOf,
} from './model';
import { Bullets, Card, PillState, Tag, TickIcon } from './parts';
import { SCEN, cx, fmt, lowerFirst } from './labels';
import { usePlan2 } from './context';

/** The tools above every plan document: edit the inputs, load real books, what is estimated, what changed. */
export function PlanTop() {
  const { plan, ui, act, host } = usePlan2();
  const { numbers } = plan.company;
  const est = estIdx(plan, ui);
  const sk = skipped(plan, ui);
  const fi = flagIdx(plan);
  return (
    <>
      <div className="p2-row">
        <button type="button" className="p2-btn" onClick={() => act.openDoc(3)}>
          <SlidersHorizontal className="p2-i" aria-hidden="true" />
          Sửa {numbers.length} thông tin gốc
        </button>
        <button type="button" className="p2-btn blue" onClick={host.onLoadData}>
          <Upload className="p2-i" aria-hidden="true" />
          Nạp dữ liệu (5 phút)
        </button>
      </div>
      {host.banner}
      {host.banner === undefined && plan.checks.draft && plan.checks.failures.length > 0 && (
        <div className="p2-banner" role="note">
          <b>Bản này còn là bản nháp vì:</b>
          <Bullets items={plan.checks.failures.map((f) => f.message)} />
        </div>
      )}
      {host.banner === undefined && (est.length > 0 || sk.length > 0) && (
        <div className="p2-banner" role="note">
          <b>Đang ước:</b> {estimateNames(plan, ui).join(', ')}.{' '}
          {est.includes(fi) && numbers[fi].flag
            ? numbers[fi].flag
            : 'Số tính từ đó đã làm tròn, chỉ để tham khảo.'}
          <div className="p2-chips">
            {est.map((i) => (
              <button
                type="button"
                key={i}
                className="p2-btn sm pill"
                onClick={() => act.set({ doc: 3, card: 0, hl: i, edit: i, pane: 'doc' })}
              >
                Sửa {lowerFirst(numbers[i].name)}
              </button>
            ))}
            {sk.map((i) => (
              <button
                type="button"
                key={`q${i}`}
                className="p2-btn sm pill"
                onClick={() => act.set({ pane: 'chat' })}
              >
                Trả lời: {plan.company.questions[i].short}
              </button>
            ))}
            <button type="button" className="p2-lnk" onClick={() => act.openDoc(3)}>
              Xem cả {numbers.length} thông tin gốc
            </button>
          </div>
        </div>
      )}
      {ui.diff && (
        <div className="p2-diff" role="status">
          <b className="p2-row p2-gap6">
            <Sparkles className="p2-i" aria-hidden="true" /> Điều gì vừa đổi:
          </b>
          {ui.diff.map((d, i) => (
            <span key={i} className={`p2-dchip ${d.tone}`}>
              {d.label}: {d.from} → {d.to}
            </span>
          ))}
          <button type="button" className="p2-btn xs" onClick={() => act.set({ diff: null })}>
            <X className="p2-i" aria-hidden="true" /> Đóng
          </button>
        </div>
      )}
    </>
  );
}

export function KpiTiles() {
  const { plan, ui } = usePlan2();
  const p = plan.company.plan;
  const s = ui.scen;
  const scenName = SCEN[s].toLowerCase();
  return (
    <div className="p2-kpis">
      {p.kpis.map((k, i) => {
        let { value, sub } = k;
        let bad = false;
        if (i === 0 && s !== 1 && p.scen[0]) {
          value = `${scenValue(p.scen[0], s)} tỷ`;
          sub = `kịch bản ${scenName}`;
        }
        if (i === 1 && (s !== 1 || profitMoved(plan, ui))) {
          value = `${fmt(profitNow(plan, ui))} tỷ`;
          sub = s !== 1 ? `kịch bản ${scenName}` : 'sau khi thử đổi giả định';
        }
        if (i === 2 && s !== 1) {
          sub = 'tính ở kịch bản chuẩn';
        }
        if (i === 3 && hasCash(plan)) {
          const m = cashMinNow(plan, ui);
          if (
            s !== 1 ||
            Math.abs(m - parseFloat(k.value.replace('−', '-').replace(',', '.'))) > 0.001
          ) {
            value = `${fmt(m)} tỷ`;
            sub = `ngưỡng ${fmt(plan.extra.threshold)}${s !== 1 ? ` · kịch bản ${scenName}` : ''}`;
          }
          bad = m < plan.extra.threshold;
        }
        return (
          <div className="p2-kpi" key={i}>
            <div className="l">
              <span>{k.label}</span>
              <Tag src={k.source} />
            </div>
            <div className={cx('v', bad && 'bad')}>{value}</div>
            <div className="s">{sub}</div>
          </div>
        );
      })}
    </div>
  );
}

function SliderRow({ k, slider }: { k: number; slider: aop.plan2.Slider }) {
  const { plan, ui, act } = usePlan2();
  const committed = ui.sl[k] ?? slider.value;
  const [v, setV] = useState(committed);
  useEffect(() => setV(committed), [committed]);
  const out = aop.plan2.sliderOut(slider, v, plan.company.plan, ui.scen);
  const commit = () => {
    if (v === committed) {
      return;
    }
    const old = aop.plan2.sliderOut(slider, committed, plan.company.plan, ui.scen);
    const moved = Math.abs(out.val - old.val) > 0.0001;
    let tone: DiffTone = '';
    if (out.bad) {
      tone = 'bad';
    } else if (out.val > old.val === slider.upGood) {
      tone = 'good';
    }
    act.slide(k, v, moved ? { label: out.label, from: old.txt0, to: out.txt0, tone } : null);
  };
  return (
    <div className="p2-sl">
      <div className="p2-sl-h">
        <span>{slider.label}</span>
        <b>
          {v}
          {slider.unit}
        </b>
      </div>
      <input
        type="range"
        min={slider.min}
        max={slider.max}
        step={1}
        value={v}
        aria-label={slider.label}
        aria-valuetext={`${v}${slider.unit}`}
        onChange={(e) => setV(Number(e.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
      />
      <div className="p2-sl-e">
        <span>
          {slider.min}
          {slider.unit}
        </span>
        <span>
          {slider.max}
          {slider.unit}
        </span>
      </div>
      <div className="p2-sl-o">
        <span>{out.label}</span>
        <b className={out.bad ? 'bad' : undefined} aria-live="polite">
          {out.txt}
        </b>
      </div>
    </div>
  );
}

export function Sliders() {
  const { plan } = usePlan2();
  return (
    <>
      {plan.extra.sliders.map((s, k) => (
        <SliderRow key={k} k={k} slider={s} />
      ))}
      <p className="p2-mut p2-small p2-mt10x">
        Kéo để thử. Thả tay là cả 11 tài liệu tính lại và hiện ở “Điều gì vừa đổi”.
      </p>
    </>
  );
}

/** A limit keeps its figure on one line; the reason in brackets goes under it as a note. */
function Limit({ text }: { text: string }) {
  const at = text.indexOf(' (');
  if (at < 0) {
    return <>{text}</>;
  }
  return (
    <>
      <span className="nw">{text.slice(0, at)}</span>
      <span className="note">{text.slice(at + 1)}</span>
    </>
  );
}

export function ThTable({ full = false }: { full?: boolean }) {
  const { plan, ui } = usePlan2();
  return (
    <div className="p2-tw">
      <table className="p2-t">
        <thead>
          <tr>
            <th scope="col">Ngưỡng kiểm soát</th>
            <th scope="col" className="n">
              Mốc giới hạn
            </th>
            <th scope="col" className="n">
              Hiện tại
            </th>
            <th scope="col">Trạng thái</th>
            {full && <th scope="col">Bật theo công tắc</th>}
          </tr>
        </thead>
        <tbody>
          {thRows(plan, ui).map((r, i) => (
            <tr key={i}>
              <td>
                <b>{r.name}</b>
              </td>
              <td className="n wrap">
                <Limit text={r.limit} />
              </td>
              <td className="n">{r.current}</td>
              <td>
                <PillState state={r.state} tick={r.state === 'ok'}>
                  {i === 0 && r.state === 'bad' ? 'Dưới ngưỡng' : undefined}
                </PillState>
              </td>
              {full && <td className="p2-mut">{r.why}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function CardsTable() {
  const { plan, act } = usePlan2();
  return (
    <div className="p2-tw">
      <table className="p2-t">
        <thead>
          <tr>
            <th scope="col">Thẻ thay đổi</th>
            <th scope="col">Người dẫn</th>
            <th scope="col" className="n">
              Tiền
            </th>
            <th scope="col">Đích</th>
            <th scope="col">Hạn</th>
            <th scope="col">Trạng thái</th>
          </tr>
        </thead>
        <tbody>
          {plan.company.plan.cards.map((k) => (
            <tr
              key={k.n}
              className="click"
              tabIndex={0}
              onClick={() => act.openCard(k.n)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  act.openCard(k.n);
                }
              }}
            >
              <td>
                <b>
                  {k.n}. {k.name}
                </b>
              </td>
              <td>{k.lead}</td>
              <td className="n">{k.money}</td>
              <td>{k.goal}</td>
              <td className="nw">{k.due}</td>
              <td>
                <PillState state={k.status.state}>{k.status.label}</PillState>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The target choice on the gap card: take the proposed target, keep the owner's, or ask. */
export function GapBlock() {
  const { plan, ui, act } = usePlan2();
  const p = plan.company.plan;
  const x = plan.extra;
  if (ui.gap === 1) {
    return (
      <div className="p2-done-note">
        <CheckCircle2 className="p2-i" aria-hidden="true" /> {x.picked}
      </div>
    );
  }
  if (ui.gap === 2) {
    return (
      <div className="p2-done-note warn">
        <Info className="p2-i" aria-hidden="true" /> {x.pickedKeep}
      </div>
    );
  }
  return (
    <>
      <p>{p.gap.body}</p>
      <ul className="p2-bul p2-gap-alts">
        {p.gap.alternatives.map((a, i) => (
          <li key={i}>{a}</li>
        ))}
      </ul>
      <div className="p2-row">
        {x.pick[0] && (
          <button type="button" className="p2-btn pri" onClick={() => act.chip(x.pick[0])}>
            {x.pick[0]}
          </button>
        )}
        {x.pick[1] && (
          <button type="button" className="p2-btn" onClick={() => act.chip(x.pick[1])}>
            {x.pick[1]}
          </button>
        )}
        <button
          type="button"
          className="p2-btn"
          onClick={() => {
            act.setPane('chat');
            requestAnimationFrame(() => document.getElementById('p2-composer-input')?.focus());
          }}
        >
          <MessageSquare className="p2-i" aria-hidden="true" /> Hỏi quân sư
        </button>
      </div>
    </>
  );
}

function MiniSeg({
  options,
  current,
  label,
  onPick,
}: {
  options: string[];
  current: number;
  label: string;
  onPick: (i: number) => void;
}) {
  return (
    <span className="p2-mini-seg" role="group" aria-label={label}>
      {options.map((o, oi) => (
        <button
          type="button"
          key={oi}
          className={oi === current ? 'on' : undefined}
          aria-pressed={oi === current}
          onClick={() => onPick(oi)}
        >
          {o}
        </button>
      ))}
    </span>
  );
}

/** The six switches of how the company makes money; editable on the confirmation sheet. */
function SwitchPick({
  options,
  current,
  label,
  editable,
  onPick,
}: {
  options: string[];
  current: number;
  label: string;
  editable: boolean;
  onPick: (option: number) => void;
}) {
  if (!editable) {
    return <b className="val">{options[current]}</b>;
  }
  return <MiniSeg options={options} current={current} label={label} onPick={onPick} />;
}

export function SwitchesCard({ editable }: { editable: boolean }) {
  const { plan, ui, act } = usePlan2();
  const { switches, auto } = plan.company;
  return (
    <Card title="Cách công ty kiếm tiền (6 công tắc)" sub="Quyết định bảng nào cần, dòng nào bỏ">
      {editable && (
        <p className="p2-lead">
          Em đoán từ website. Sai thì bấm lựa chọn khác; các dòng bên dưới bật hoặc tắt theo.
        </p>
      )}
      {switches.map((s, si) => (
        <div className="p2-sw" key={s.id}>
          <div>
            <div className="nm">{s.name}</div>
            <div className="q">{s.question}</div>
          </div>
          <div>
            {s.parts ? (
              s.parts.map((part, ri) => {
                const cur = ui.sw[`${si}-${ri}`] ?? part.pick;
                return (
                  <div className="sub" key={ri}>
                    <span className="who">{part.who}</span>
                    {editable ? (
                      <MiniSeg
                        options={part.options}
                        current={cur}
                        label={`${s.name}: ${part.who}`}
                        onPick={(oi) => act.pickSwitch(`${si}-${ri}`, oi)}
                      />
                    ) : (
                      <b className="val">{part.options[cur]}</b>
                    )}
                  </div>
                );
              })
            ) : (
              <SwitchPick
                options={s.options ?? []}
                current={ui.sw[String(si)] ?? s.pick ?? 0}
                label={s.name}
                editable={editable}
                onPick={(oi) => act.pickSwitch(String(si), oi)}
              />
            )}
            <div className="why">
              <Tag src={s.source} />
              <span>{s.why}</span>
            </div>
          </div>
        </div>
      ))}
      {auto.map((a) => (
        <div className="p2-sw" key={a.id}>
          <div>
            <div className="nm">{a.name}</div>
            <div className="q">{a.question}</div>
          </div>
          <div>
            <b className="val">{a.value}</b>
            <div className="why">
              <Tag src={a.source} />
              <span>Em tự suy ra, không cần hỏi.</span>
            </div>
          </div>
        </div>
      ))}
    </Card>
  );
}

function RowEditor({ i, name, value }: { i: number; name: string; value: string }) {
  const { act } = usePlan2();
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.scrollIntoView?.({ block: 'center' });
  }, []);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    act.saveRow(i, ref.current?.value ?? '');
  };
  return (
    <form className="p2-row p2-edit" onSubmit={submit}>
      <input
        ref={ref}
        defaultValue={value}
        aria-label={`Sửa ${name}`}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && isComposing(e)) {
            e.preventDefault();
            return;
          }
          if (e.key === 'Escape' && !isComposing(e)) {
            act.editRow(null);
          }
        }}
      />
      <button type="submit" className="p2-btn sm pri">
        Lưu
      </button>
    </form>
  );
}

/** The inputs every document uses, with where each came from. */
export function SourcesCard({ mode }: { mode: 'research' | 'sheet' | 'plan' }) {
  const { plan, ui, act } = usePlan2();
  const { numbers } = plan.company;
  return (
    <Card
      title="Nguồn dữ liệu đầu vào đang dùng cho cả 11 tài liệu"
      sub={mode === 'research' ? 'đang điền dần' : undefined}
    >
      <div className="p2-tw">
        <table className="p2-t">
          <thead>
            <tr>
              <th scope="col">Thông tin đầu vào</th>
              <th scope="col">Giá trị đang áp dụng</th>
              <th scope="col">Nguồn ghi nhận</th>
              {mode !== 'research' && (
                <th scope="col">
                  <span className="p2-sr">Thao tác</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {numbers.map((n, i) => {
              const src = srcOf(plan, ui, i);
              const v = valOf(plan, ui, i);
              const ok = ui.ok.includes(i);
              const flag = !!n.flag && !ok && mode !== 'research';
              const pending = mode === 'research' && src !== 'Web';
              let action: ReactNode = null;
              if (ui.edit === i && mode !== 'research') {
                action = <RowEditor i={i} name={n.name} value={v} />;
              } else if (mode === 'sheet') {
                action = ok ? (
                  <>
                    <PillState state="ok" tick>
                      Đúng
                    </PillState>{' '}
                    <button type="button" className="p2-btn xs" onClick={() => act.editRow(i)}>
                      Sửa
                    </button>
                  </>
                ) : (
                  <>
                    <button type="button" className="p2-btn sm" onClick={() => act.confirmRow(i)}>
                      Đúng
                    </button>{' '}
                    <button type="button" className="p2-btn sm" onClick={() => act.editRow(i)}>
                      Sửa
                    </button>
                  </>
                );
              } else if (mode === 'plan') {
                action = (
                  <button
                    type="button"
                    className="p2-btn xs"
                    aria-label={`Sửa ${n.name}`}
                    onClick={() => act.editRow(i)}
                  >
                    Sửa
                  </button>
                );
              }
              const cls = [flag ? 'flag' : '', ui.hl === i ? 'hl' : ''].filter(Boolean).join(' ');
              return (
                <tr key={n.id} className={cls || undefined}>
                  <td className="k">{n.name}</td>
                  <td>
                    {pending ? (
                      <span className="p2-mut">Đang ước theo ngành…</span>
                    ) : (
                      <>
                        {v}
                        <span className="note">{n.note}</span>
                        {flag && <span className="flagtx">{n.flag}</span>}
                      </>
                    )}
                  </td>
                  <td>
                    {pending ? (
                      <span className="p2-tag t-NA">đang tìm</span>
                    ) : (
                      <>
                        <Tag src={src} long />
                        {ok && n.source === 'Uoc' && ui.vals[i] == null && mode !== 'sheet' && (
                          <span className="note">anh/chị đã xác nhận</span>
                        )}
                        {!ok && n.source === 'Uoc' && mode === 'plan' && (
                          <span className="note">chưa xác nhận</span>
                        )}
                      </>
                    )}
                  </td>
                  {mode !== 'research' && <td className="nw">{action}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export function NaCard() {
  const { plan } = usePlan2();
  const na = plan.company.notApplicable;
  if (na.length === 0) {
    return null;
  }
  return (
    <Card title="Không áp dụng cho công ty này" sub={`${na.length} dòng em đã tắt theo công tắc`}>
      <div className="p2-tw">
        <table className="p2-t">
          <tbody>
            {na.map((r) => (
              <tr key={r.name}>
                <td className="k">{r.name}</td>
                <td className="p2-mut">Vì {r.reason}</td>
                <td className="nw">
                  <Tag src="NA" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export function FoundTable() {
  const { plan } = usePlan2();
  return (
    <div className="p2-tw">
      <table className="p2-t">
        <thead>
          <tr>
            <th scope="col">Điều em thấy</th>
            <th scope="col">Nguồn ghi nhận</th>
          </tr>
        </thead>
        <tbody>
          {plan.company.research.found.map((f, i) => (
            <tr key={i}>
              <td>{f.text}</td>
              <td>
                <Tag src={f.source} long />
                <span className="note">{f.page}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ScenTable() {
  const { plan, ui } = usePlan2();
  const th = plan.extra.threshold;
  const cols = [0, 1, 2] as const;
  return (
    <div className="p2-tw">
      <table className="p2-t">
        <thead>
          <tr>
            <th scope="col">
              <span className="p2-sr">Dòng</span>
            </th>
            {cols.map((c) => (
              <th key={c} scope="col" className={cx('n', ui.scen === c && 'colon')}>
                {SCEN[c]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {plan.company.plan.scen.map((r, ri) => (
            <tr key={ri}>
              <td>{r.name}</td>
              {cols.map((c) => {
                const v = scenValue(r, c);
                const bad = ri === 2 && parseFloat(v.replace('−', '-').replace(',', '.')) < th;
                return (
                  <td key={c} className={cx('n', ui.scen === c && 'colon', bad && 'p2-bad-tx')}>
                    {v}
                    {bad ? ' · dưới ngưỡng' : ''}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export { Bullets, TickIcon };
