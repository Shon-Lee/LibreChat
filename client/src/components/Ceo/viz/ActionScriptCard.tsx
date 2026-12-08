import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { VizActionScriptBlock } from './types';
import { VizHeader } from './primitives';

const COPY_LABEL: Record<VizActionScriptBlock['channel'], string> = {
  zalo: 'Chép gửi Zalo',
  call: 'Chép kịch bản',
  meeting: 'Chép kịch bản',
};

const CHANNEL_LABEL: Record<VizActionScriptBlock['channel'], string> = {
  zalo: 'Tin nhắn Zalo',
  call: 'Kịch bản gọi điện',
  meeting: 'Kịch bản gặp mặt',
};

export default function ActionScriptCard({
  block,
  onCopy,
}: {
  block: VizActionScriptBlock;
  onCopy?: (text: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      await navigator.clipboard?.writeText(block.body);
    } catch {
      /* clipboard can be blocked; the host callback still receives the text */
    }
    onCopy?.(block.body);
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  };

  return (
    <section className="cos-viz cos-viz-card cos-viz-script">
      <VizHeader title={block.title} sub={CHANNEL_LABEL[block.channel]} />
      {block.ladder && block.ladder.length > 0 && (
        <ol className="cos-viz-ladder">
          {block.ladder.map((rung, i) => (
            <li key={`${rung.step}-${i}`}>
              <span className="cos-viz-ladder-n num" aria-hidden="true">
                {i + 1}
              </span>
              <div>
                <strong>{rung.step}</strong>
                <p>{rung.text}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
      <blockquote className="cos-viz-msg">{block.body}</blockquote>
      <button
        type="button"
        className="cos-viz-btn"
        data-variant="primary"
        onClick={copy}
        aria-live="polite"
      >
        {copied ? (
          <Check size={14} strokeWidth={1.5} aria-hidden="true" />
        ) : (
          <Copy size={14} strokeWidth={1.5} aria-hidden="true" />
        )}
        {copied ? 'Đã chép, dán vào Zalo' : COPY_LABEL[block.channel]}
      </button>
    </section>
  );
}
