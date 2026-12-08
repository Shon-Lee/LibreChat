import type { VizOptionStressBlock, VizTone } from './types';
import { DotBadge, formatVnd, VizHeader } from './primitives';
import { COPY } from './copy';

export function runwayTone(months: number | null): VizTone {
  if (months == null) {
    return 'neutral';
  }
  if (months < 3) {
    return 'bad';
  }
  return months < 6 ? 'warn' : 'ok';
}

const months = (n: number | null) => (n == null ? 'Không hoàn vốn' : `${n} tháng`);

export default function OptionStressTableCard({ block }: { block: VizOptionStressBlock }) {
  return (
    <section className="cos-viz cos-viz-card cos-viz-stress">
      <VizHeader
        title={block.title}
        sub={block.stressNote ? `Cơn bão kép: ${block.stressNote}` : undefined}
      />
      <div className="cos-viz-tablewrap" role="region" tabIndex={0} aria-label={block.title}>
        <table className="cos-viz-table">
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">{COPY.tieuChi}</span>
              </th>
              {block.options.map((o) => (
                <th key={o.key} scope="col" data-recommended={o.recommended || undefined}>
                  <span className="cos-viz-optkey">{o.key}</span>
                  {o.label}
                  {o.recommended && <DotBadge tone="ok">{COPY.nenChon}</DotBadge>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">{COPY.tienBoRaTruoc}</th>
              {block.options.map((o) => (
                <td key={o.key} className="num" data-recommended={o.recommended || undefined}>
                  {formatVnd(o.upfrontCashVnd)}
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row">{COPY.hoanVon}</th>
              {block.options.map((o) => (
                <td key={o.key} className="num" data-recommended={o.recommended || undefined}>
                  {months(o.paybackMonths)}
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row">{COPY.quaConBaoKepCon}</th>
              {block.options.map((o) => (
                <td key={o.key} data-recommended={o.recommended || undefined}>
                  <DotBadge tone={runwayTone(o.stressRunwayMonths)}>
                    {o.stressRunwayMonths == null ? 'Chưa nhập tiền mặt' : `${o.stressRunwayMonths} tháng`}
                  </DotBadge>
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row">{COPY.nhanDinh}</th>
              {block.options.map((o) => (
                <td key={o.key} data-recommended={o.recommended || undefined}>
                  {o.verdict}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}
