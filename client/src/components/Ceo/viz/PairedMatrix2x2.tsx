import { useState } from 'react';
import type { VizPairedMove, VizQuadrantKey, VizSwotItem } from './types';
import { VizHeader } from './primitives';
import { COPY } from './copy';

export const DEFAULT_QUADRANT_TITLES: Record<VizQuadrantKey, string> = {
  strengths: 'Điểm mạnh có số thật',
  weaknesses: 'Điểm yếu đang rò tiền',
  opportunities: 'Cơ hội sát sườn',
  threats: 'Đe dọa sát sườn',
};

const ORDER: VizQuadrantKey[] = ['strengths', 'weaknesses', 'opportunities', 'threats'];

const MOVE_PAIR: Record<VizPairedMove['kind'], [VizQuadrantKey, VizQuadrantKey]> = {
  SO: ['strengths', 'opportunities'],
  ST: ['strengths', 'threats'],
  WO: ['weaknesses', 'opportunities'],
  WT: ['weaknesses', 'threats'],
};

const MOVE_LABEL: Record<VizPairedMove['kind'], string> = {
  SO: 'Dùng mạnh · đón cơ hội',
  ST: 'Dùng mạnh · chặn đe dọa',
  WO: 'Vá yếu · nhờ cơ hội',
  WT: 'Vá yếu · né đe dọa',
};

export default function PairedMatrix2x2({
  title = 'Nội lực & Thị trường',
  sub,
  strengths,
  weaknesses,
  opportunities,
  threats,
  moves = [],
  titles,
  onSelectMove,
}: {
  title?: string;
  sub?: string;
  strengths: VizSwotItem[];
  weaknesses: VizSwotItem[];
  opportunities: VizSwotItem[];
  threats: VizSwotItem[];
  moves?: VizPairedMove[];
  titles?: Partial<Record<VizQuadrantKey, string>>;
  onSelectMove?: (moveId: string) => void;
}) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const shownId = hoverId ?? activeId;
  const active = moves.find((m) => m.id === shownId);
  const lit: VizQuadrantKey[] = active ? MOVE_PAIR[active.kind] : [];
  const items: Record<VizQuadrantKey, VizSwotItem[]> = {
    strengths,
    weaknesses,
    opportunities,
    threats,
  };
  const heads = { ...DEFAULT_QUADRANT_TITLES, ...titles };

  return (
    <section className="cos-viz cos-viz-card cos-viz-matrix">
      <VizHeader title={title} sub={sub} />
      <div className="cos-viz-quads">
        {ORDER.map((key) => (
          <div
            key={key}
            className="cos-viz-quad"
            data-quad={key}
            data-active={lit.includes(key) || undefined}
          >
            <h4>{heads[key]}</h4>
            {items[key].length === 0 ? (
              <p className="cos-viz-empty">{COPY.chuaCoDuKien}</p>
            ) : (
              <ul>
                {items[key].map((item) => (
                  <li
                    key={item.id}
                    data-paired={active?.pairCodes.includes(item.code) || undefined}
                  >
                    <span>{item.text}</span>
                    <b className="cos-viz-chip num">{item.evidenceNote}</b>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
      {moves.length > 0 && (
        <div className="cos-viz-moves" role="group" aria-label="Nước đi ghép đôi">
          {moves.map((move) => (
            <button
              key={move.id}
              type="button"
              className="cos-viz-move"
              aria-pressed={activeId === move.id}
              onMouseEnter={() => setHoverId(move.id)}
              onMouseLeave={() => setHoverId(null)}
              onFocus={() => setHoverId(move.id)}
              onBlur={() => setHoverId(null)}
              onClick={() => {
                setActiveId(activeId === move.id ? null : move.id);
                onSelectMove?.(move.id);
              }}
            >
              <span className="cos-viz-kicker">{MOVE_LABEL[move.kind]}</span>
              <strong>{move.action}</strong>
              {move.impactNote && <span className="cos-viz-sub num">{move.impactNote}</span>}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
