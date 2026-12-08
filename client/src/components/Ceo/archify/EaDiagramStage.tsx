import { useCallback, useEffect, useRef, useState } from 'react';
import { Plus, Minus, Maximize2 } from 'lucide-react';
import type { KeyboardEvent, MouseEvent, ReactNode } from 'react';

const MIN_ZOOM = 0.6;
const MAX_ZOOM = 2.4;
const STEP = 0.2;

/**
 * One Archify drawing with zoom/fit controls and click-to-focus. Nodes are found by `nodeAttr`
 * (for example `data-capability-id`); clicks and Enter/Space on a node call `onSelect` with it.
 */
export default function EaDiagramStage({
  svg,
  label,
  nodeAttr,
  selectedId,
  onSelect,
  testId,
  aside,
}: {
  svg: string;
  label: string;
  nodeAttr: string;
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  testId?: string;
  aside?: ReactNode;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) {
      return;
    }
    host.querySelectorAll(`[${nodeAttr}]`).forEach((el) => {
      const id = el.getAttribute(nodeAttr);
      el.setAttribute('tabindex', '0');
      el.setAttribute('aria-pressed', id === selectedId ? 'true' : 'false');
      if (selectedId) {
        el.setAttribute('data-dim', id === selectedId ? 'false' : 'true');
      } else {
        el.removeAttribute('data-dim');
      }
    });
  }, [svg, nodeAttr, selectedId]);

  const pick = useCallback(
    (target: EventTarget | null) => {
      const el = (target as Element | null)?.closest?.(`[${nodeAttr}]`);
      const id = el?.getAttribute(nodeAttr);
      if (id && onSelect) {
        onSelect(id);
      }
    },
    [nodeAttr, onSelect],
  );

  const onClick = (event: MouseEvent<HTMLDivElement>) => pick(event.target);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      const el = (event.target as Element).closest?.(`[${nodeAttr}]`);
      if (el) {
        event.preventDefault();
        pick(el);
      }
    }
  };

  const zoomBy = (delta: number) =>
    setZoom((z) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round((z + delta) * 10) / 10)));

  return (
    <div className="cos-ea-stage-wrap" data-has-aside={aside ? 'true' : undefined}>
      <div className="cos-ax-stage cos-ea-stage" data-testid={testId}>
        <div className="cos-ea-zoom" role="group" aria-label="Thu phóng sơ đồ">
          <button
            type="button"
            className="cos-ax-icon"
            onClick={() => zoomBy(STEP)}
            disabled={zoom >= MAX_ZOOM}
            aria-label="Phóng to"
          >
            <Plus size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="cos-ax-icon"
            onClick={() => zoomBy(-STEP)}
            disabled={zoom <= MIN_ZOOM}
            aria-label="Thu nhỏ"
          >
            <Minus size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="cos-ax-icon"
            onClick={() => setZoom(1)}
            disabled={zoom === 1}
            aria-label="Vừa khung"
          >
            <Maximize2 size={13} aria-hidden="true" />
          </button>
        </div>
        <div className="cos-ea-scroll" data-zoomed={zoom !== 1 ? 'true' : undefined}>
          {/* Keyboard handling lives on the focusable SVG nodes; this wrapper only delegates. */}
          <div
            ref={hostRef}
            className="cos-ax-svg cos-ea-svg"
            role="figure"
            aria-label={label}
            style={{ width: `${zoom * 100}%` }}
            onClick={onClick}
            onKeyDown={onKeyDown}
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        </div>
      </div>
      {aside}
    </div>
  );
}
