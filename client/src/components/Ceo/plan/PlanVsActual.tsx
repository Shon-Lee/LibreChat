import { useId, useState } from 'react';
import type { CSSProperties } from 'react';
import { Pencil } from 'lucide-react';
import type { CeoMonthlyPlanActualRow, CeoPlanDoc } from 'librechat-data-provider';
import { useCeoPatchActualsMutation } from '~/data-provider';
import { formatMoney } from '../format';
import { useLocalize } from '~/hooks';
import { useCeo } from '../context';
import { parseInput } from './Detail';

function formatDelta(delta: number, invertGood = false): { text: string; tone: 'green' | 'amber' } {
  const positive = delta >= 0;
  const good = invertGood ? delta <= 0 : positive;
  let sign = '';
  if (delta > 0) {
    sign = '+';
  } else if (delta < 0) {
    sign = '-';
  }
  return {
    text: delta === 0 ? 'Khớp kế hoạch' : `${sign}${formatMoney(Math.abs(delta))}`,
    tone: good ? 'green' : 'amber',
  };
}

export default function PlanVsActual({
  doc,
  rows,
  initialEditMonth,
}: {
  doc: CeoPlanDoc;
  rows: CeoMonthlyPlanActualRow[];
  initialEditMonth?: number | null;
}) {
  const localize = useLocalize();
  const { company, toast } = useCeo();
  const patchActuals = useCeoPatchActualsMutation(company.id);
  const captionId = useId();

  const [editingMonth, setEditingMonth] = useState<number | null>(initialEditMonth ?? null);
  const [revInput, setRevInput] = useState('');
  const [spendInput, setSpendInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [error, setError] = useState(false);

  const openEditor = (row: CeoMonthlyPlanActualRow) => {
    setEditingMonth(row.month);
    setRevInput(row.revenueActual != null ? formatMoney(row.revenueActual) : '');
    setSpendInput(row.spendActual != null ? formatMoney(row.spendActual) : '');
    setNoteInput(row.note ?? '');
    setError(false);
  };

  const saveMonth = (month: number) => {
    const revTrim = revInput.trim();
    const spendTrim = spendInput.trim();
    const parsedRev = revTrim ? parseInput(revTrim, 'đ') : null;
    const parsedSpend = spendTrim ? parseInput(spendTrim, 'đ') : null;
    if (
      (revTrim && (parsedRev == null || parsedRev < 0)) ||
      (spendTrim && (parsedSpend == null || parsedSpend < 0))
    ) {
      setError(true);
      return;
    }
    const prevRow = rows.find((r) => r.month === month);
    const prevRev = prevRow?.revenueActual ?? null;
    const prevSpend = prevRow?.spendActual ?? null;
    const prevNote = prevRow?.note ?? '';
    patchActuals.mutate(
      {
        docId: doc.id,
        patch: {
          month,
          revenueActual: parsedRev,
          spendActual: parsedSpend,
          note: noteInput.trim(),
        },
      },
      {
        onSuccess: () => {
          toast(localize('com_cos_toast_saved_edit'), {
            detail: localize('com_cos_month_n', { n: month }),
            undoLabel: localize('com_cos_undo'),
            onUndo: () =>
              patchActuals.mutate({
                docId: doc.id,
                patch: { month, revenueActual: prevRev, spendActual: prevSpend, note: prevNote },
              }),
          });
          setEditingMonth(null);
        },
        onError: () => setError(true),
      },
    );
  };

  const updatedCount = rows.filter((r) => r.revenueActual != null || r.spendActual != null).length;
  const maxBar = Math.max(
    1,
    ...rows.flatMap((r) => [r.revenuePlanned, r.revenueActual ?? 0, r.spendPlanned]),
  );
  const anyEstimated = rows.some((r) => r.revenuePlannedEstimated || r.spendPlannedEstimated);

  return (
    <section className="cos-pva-panel" aria-labelledby={captionId}>
      <div className="cos-pva-head">
        <div>
          <h3 id={captionId} className="cos-sec-h">
            {localize('com_cos_pva_title')}
          </h3>
          <p className="cos-muted cos-small cos-m0">{localize('com_cos_pva_sub')}</p>
        </div>
        <span className="cos-badge num">
          {localize('com_cos_pva_saved_months', { n: updatedCount })}
        </span>
      </div>

      {anyEstimated && (
        <div className="cos-banner cos-banner-info" role="note">
          <span>{localize('com_cos_pva_est_banner')}</span>
        </div>
      )}

      {/* 12-Month Paired Plan vs. Actual Bar Strip */}
      <div className="cos-pva-chart num" role="group" aria-label={localize('com_cos_pva_title')}>
        {rows.map((row) => {
          const planH = Math.max(8, Math.round((row.revenuePlanned / maxBar) * 100));
          const actH =
            row.revenueActual != null
              ? Math.max(8, Math.round((row.revenueActual / maxBar) * 100))
              : planH;
          const short = row.revenueActual != null && row.revenueActual < row.revenuePlanned;
          return (
            <button
              key={row.month}
              type="button"
              className="cos-pva-bar-col"
              data-active={editingMonth === row.month || undefined}
              onClick={() => openEditor(row)}
              title={`${localize('com_cos_month_n', { n: row.month })}: ${
                row.revenueActual != null
                  ? formatMoney(row.revenueActual)
                  : localize('com_cos_ev_not_entered')
              } / ${formatMoney(row.revenuePlanned)}`}
            >
              <span className="cos-pva-pair" aria-hidden="true">
                <i className="cos-pva-b-plan" style={{ height: `${planH}%` }} />
                <i
                  className="cos-pva-b-act"
                  data-empty={row.revenueActual == null || undefined}
                  data-short={short || undefined}
                  style={{ height: `${actH}%` }}
                />
              </span>
              <span className="cos-pva-m-lbl">{`T${row.month}`}</span>
            </button>
          );
        })}
      </div>

      {editingMonth != null && (
        <div
          className="cos-edit cos-pva-editor"
          role="group"
          aria-label={localize('com_cos_pva_rev_input', { month: editingMonth })}
        >
          <label className="cos-field">
            {localize('com_cos_pva_rev_input', { month: editingMonth })}
            <input
              className="cos-input"
              value={revInput}
              placeholder="VD: 850 triệu hoặc 1,2 tỷ"
              onChange={(e) => setRevInput(e.target.value)}
            />
          </label>
          <label className="cos-field">
            {localize('com_cos_pva_spend_input', { month: editingMonth })}
            <input
              className="cos-input"
              value={spendInput}
              placeholder="VD: 620 triệu"
              onChange={(e) => setSpendInput(e.target.value)}
            />
          </label>
          <label className="cos-field cos-field-wide">
            {localize('com_cos_pva_note_input')}
            <input
              className="cos-input"
              value={noteInput}
              placeholder="VD: Chậm thu 1 đơn khách đại lý sang đầu tháng sau"
              onChange={(e) => setNoteInput(e.target.value)}
            />
          </label>
          {error && (
            <p className="cos-banner cos-banner-error cos-field-wide cos-m0" role="alert">
              {localize('com_cos_edit_error')}
            </p>
          )}
          <div className="cos-edit-actions">
            <button
              type="button"
              className="cos-btn cos-btn-sm"
              onClick={() => setEditingMonth(null)}
            >
              {localize('com_cos_cancel')}
            </button>
            <button
              type="button"
              className="cos-btn cos-btn-sm cos-btn-pri"
              disabled={patchActuals.isLoading}
              onClick={() => saveMonth(editingMonth)}
            >
              {localize('com_cos_save')}
            </button>
          </div>
        </div>
      )}

      {/* Modern Web Guidance responsive-table: sticky headers + @container stacked mobile cards */}
      <div tabIndex={0} role="region" aria-labelledby={captionId} className="cos-pva-table-wrap">
        <table
          className="cos-pva-table num"
          style={
            {
              '--col-rev': `"${localize('com_cos_pva_col_rev')}"`,
              '--col-spend': `"${localize('com_cos_pva_col_spend')}"`,
              '--col-delta': `"${localize('com_cos_pva_col_delta')}"`,
            } as CSSProperties
          }
        >
          <thead>
            <tr>
              <th scope="col">{localize('com_cos_pva_col_month')}</th>
              <th scope="col">{localize('com_cos_pva_col_rev')}</th>
              <th scope="col">{localize('com_cos_pva_col_spend')}</th>
              <th scope="col">{localize('com_cos_pva_col_delta')}</th>
              <th scope="col">{localize('com_cos_pva_col_action')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const revVar = row.revenueDelta != null ? formatDelta(row.revenueDelta, false) : null;
              const spendVar = row.spendDelta != null ? formatDelta(row.spendDelta, true) : null;
              const activeVar = revVar ?? spendVar;
              const varPrefix = revVar ? 'DT' : 'Chi';
              return (
                <tr key={row.month}>
                  <th scope="row">
                    <span>{localize('com_cos_month_n', { n: row.month })}</span>
                    {row.note ? <small className="cos-pva-row-note">{row.note}</small> : null}
                  </th>
                  <td>
                    <b>
                      {row.revenueActual != null
                        ? formatMoney(row.revenueActual)
                        : localize('com_cos_ev_not_entered')}
                    </b>{' '}
                    <span className="cos-muted">/ {formatMoney(row.revenuePlanned)}</span>
                  </td>
                  <td>
                    <b>
                      {row.spendActual != null
                        ? formatMoney(row.spendActual)
                        : localize('com_cos_ev_not_entered')}
                    </b>{' '}
                    <span className="cos-muted">/ {formatMoney(row.spendPlanned)}</span>
                  </td>
                  <td>
                    {activeVar ? (
                      <span className="cos-health-pill" data-tone={activeVar.tone}>
                        {`${varPrefix}: ${activeVar.text}`}
                      </span>
                    ) : (
                      <span className="cos-muted">—</span>
                    )}
                  </td>
                  <td>
                    {doc.status !== 'old' && (
                      <button type="button" className="cos-link" onClick={() => openEditor(row)}>
                        <Pencil size={13} aria-hidden="true" />
                        {localize(row.revenueActual != null ? 'com_cos_edit' : 'com_cos_pva_enter')}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
