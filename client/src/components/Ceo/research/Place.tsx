import { aop } from 'librechat-data-provider';
import type { ResearchView } from './hooks';
import { CapFlags, InputRows, PosturePanel, ReviewPoints, UnmeasuredThresholds } from './Engine';
import { elementsIn } from './elements';
import { STATUS_TEXT, StatusTag, basisText, figureText } from './Status';
import { Lines } from './Line';

const GROUPS = Object.keys(aop.ELEMENT_GROUP_SIZES) as aop.ElementGroupLetter[];

export const placeAnchor = (docId: aop.ArtifactId): string => `rs-place-${docId}`;

function StatusCounts({ view, ids }: { view: ResearchView; ids: readonly aop.ElementId[] }) {
  const counts = new Map<string, number>();
  for (const id of ids) {
    const s = view.statusOf(id);
    counts.set(s, (counts.get(s) ?? 0) + 1);
  }
  return (
    <p className="rs-muted rs-counts">
      {[...counts.entries()]
        .map(([s, n]) => `${n} ${STATUS_TEXT[s as keyof typeof STATUS_TEXT]}`)
        .join(' · ')}
    </p>
  );
}

/** Trò chuyện và dữ liệu: all 87 elements grouped A to G, each with its status and the page it came from. */
function SourceList({ view }: { view: ResearchView }) {
  return (
    <section
      className="rs-panel"
      aria-label="Toàn bộ nguồn của hồ sơ"
      data-research-panel="sources"
    >
      <h3>Toàn bộ hồ sơ và nguồn ({aop.ELEMENT_IDS.length} mục)</h3>
      <StatusCounts view={view} ids={aop.ELEMENT_IDS} />
      {GROUPS.map((letter) => (
        <div key={letter} className="rs-group" data-group={letter}>
          <h4>
            {letter}. {aop.ELEMENT_GROUP_NAMES[letter]}
          </h4>
          <Lines view={view} ids={aop.elementsOfGroup(letter)} withSource />
        </div>
      ))}
    </section>
  );
}

const CASH_NAMES: Readonly<Record<aop.FigureKey, string>> = {
  cash: 'Tiền và tương đương tiền',
  term_deposits: 'Tiền gửi có kỳ hạn',
};

/** Every keyed cash figure in the dossier, cash first and term deposits beside it, each with its source. */
export function cashFigures(items: readonly aop.DossierItem[]) {
  const rows = items.flatMap((item) =>
    (item.figures ?? []).flatMap((figure) =>
      figure.key ? [{ item, figure, key: figure.key }] : [],
    ),
  );
  return rows.sort(
    (a, b) =>
      b.figure.period.localeCompare(a.figure.period) ||
      aop.FIGURE_KEYS.indexOf(a.key) - aop.FIGURE_KEYS.indexOf(b.key),
  );
}

/** Bảng 6: cash and term deposits as two lines; the engine counts both as the money the company has. */
function CashFigures({ view }: { view: ResearchView }) {
  const rows = cashFigures(view.rec.items);
  if (rows.length === 0) {
    return null;
  }
  return (
    <section className="rs-panel" aria-label="Tiền và tiền gửi" data-research-panel="cash">
      <h3>Tiền và tiền gửi theo hồ sơ</h3>
      <ul className="rs-rows">
        {rows.map(({ item, figure, key }) => (
          <li key={`${item.elementId}-${key}-${figure.period}`} data-figure={key}>
            <div className="rs-row-main">
              <span className="rs-row-label">
                {CASH_NAMES[key]} ({figure.period}
                {figure.consolidated ? ', hợp nhất' : ''})
              </span>
              <span className="rs-row-value">{figureText(figure)}</span>
              <span className="rs-line-tags">
                <StatusTag
                  status={view.statusOf(item.elementId)}
                  source={item.sources?.[0]}
                  basis={basisText(item.basis)}
                />
              </span>
            </div>
          </li>
        ))}
      </ul>
      <p className="rs-muted">
        Kế hoạch tính cả hai dòng là tiền công ty đang có, khi đặt số tháng tiền mặt tối thiểu và
        tiền đầu kỳ.
      </p>
    </section>
  );
}

/**
 * The research inside one document: the engine panels that belong here, then every dossier element the
 * framework places on this document, each with its status label. Nothing here is a placeholder: a line
 * with no data says "chưa có", a failed read says so and offers "Thử lại".
 */
export default function ResearchPlace({
  docId,
  view,
}: {
  docId: aop.ArtifactId;
  view: ResearchView | null;
}) {
  const ids = elementsIn(docId);
  return (
    <div className="rs-place" id={placeAnchor(docId)} data-research-place={docId}>
      {docId === 'today' && <ReviewPoints />}
      {view && docId === 'sheet-6' && <CashFigures view={view} />}
      {docId === 'sheet-7' && (
        <>
          <PosturePanel view={view} />
          <UnmeasuredThresholds />
        </>
      )}
      {docId !== 'today' && (
        <InputRows
          docId={docId}
          title={docId === 'data-chat' ? 'Mọi số gốc của kế hoạch và nguồn' : undefined}
        />
      )}
      {view && docId === 'data-chat' && <SourceList view={view} />}
      {view && docId !== 'data-chat' && ids.length > 0 && (
        <section
          className="rs-panel"
          aria-label="Hồ sơ cho tài liệu này"
          data-research-panel="elements"
        >
          <h3>Từ hồ sơ tìm hiểu {view.rec.host}</h3>
          <StatusCounts view={view} ids={ids} />
          <Lines view={view} ids={ids} open={ids.length <= 3} />
        </section>
      )}
    </div>
  );
}

export { CapFlags };
