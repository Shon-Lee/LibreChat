import { useEffect, useRef, useState } from 'react';
import type { EaPreset } from './compileCeoEaGraphs';
import './archify-console.css';

type HostTheme = 'light' | 'dark';

/** Follows the nearest workspace theme (`data-cos-theme`) so embedded diagrams match the shell. */
export function useHostTheme() {
  const ref = useRef<HTMLDivElement>(null);
  const [theme, setTheme] = useState<HostTheme>('light');

  useEffect(() => {
    const host = ref.current?.parentElement?.closest<HTMLElement>('[data-cos-theme]');
    if (!host) {
      return;
    }
    const read = () => setTheme(host.dataset.cosTheme === 'dark' ? 'dark' : 'light');
    read();
    if (typeof MutationObserver === 'undefined') {
      return;
    }
    const observer = new MutationObserver(read);
    observer.observe(host, { attributes: true, attributeFilter: ['data-cos-theme'] });
    return () => observer.disconnect();
  }, []);

  return { ref, theme };
}

/** A static Archify SVG inside a viz card, themed by the host workspace. */
export default function ArchifyEmbed({
  svg,
  preset = 'signal-flow',
  testId,
}: {
  svg: string;
  preset?: EaPreset;
  testId?: string;
}) {
  const { ref, theme } = useHostTheme();
  return (
    <div
      ref={ref}
      className="cos-ax cos-ax-embed"
      data-theme={theme}
      data-preset={preset}
      data-testid={testId}
    >
      <div className="cos-ax-svg" dangerouslySetInnerHTML={{ __html: svg }} />
    </div>
  );
}
