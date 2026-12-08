import { motion, useReducedMotion } from 'framer-motion';
import type { ReactNode } from 'react';

export interface PillTab<K extends string> {
  key: K;
  label: string;
  badge?: string | number;
}

const SLIDE = { duration: 0.18, ease: [0.2, 0, 0, 1] as const };

/** One compact single-row segmented control with a sliding active pill (transform-only motion). */
export default function PillTabs<K extends string>({
  id,
  label,
  tabs,
  active,
  onChange,
  trailing,
}: {
  id: string;
  label: string;
  tabs: PillTab<K>[];
  active: K;
  onChange: (key: K) => void;
  trailing?: ReactNode;
}) {
  const reduce = useReducedMotion();
  return (
    <div className="cos-pilltabs-bar">
      <div className="cos-pilltabs" role="tablist" aria-label={label}>
        {tabs.map((tab) => {
          const selected = tab.key === active;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={selected}
              className="cos-pilltab"
              data-key={tab.key}
              onClick={() => onChange(tab.key)}
            >
              {selected && (
                <motion.span
                  layoutId={`cos-pill-${id}`}
                  className="cos-pilltab-ind"
                  transition={reduce ? { duration: 0 } : SLIDE}
                  aria-hidden="true"
                />
              )}
              <span className="cos-pilltab-label">{tab.label}</span>
              {tab.badge != null && tab.badge !== '' && (
                <b className="cos-pilltab-badge num">{tab.badge}</b>
              )}
            </button>
          );
        })}
      </div>
      {trailing}
    </div>
  );
}
