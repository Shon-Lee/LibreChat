export type AnswerBlock = { kind: 'text'; text: string } | { kind: 'list'; items: string[] };

const BULLET = /^[-•*]\s+/u;

/**
 * Splits an advisor answer into paragraphs and "- " bullet lists. Only line breaks and simple
 * bullet lines are read; nothing else is treated as markup. A bullet run that the model wrote
 * inline after a sentence ("... không. - Doanh thu ...") is split onto its own lines first.
 */
export function answerBlocks(text: string): AnswerBlock[] {
  let body = text.replace(/\r\n?/g, '\n').trim();
  if (!body.includes('\n')) {
    body = body.replace(/(?<=[.:!?])\s+[-•]\s+(?=[\p{Lu}\d])/gu, '\n- ');
  }
  const blocks: AnswerBlock[] = [];
  for (const raw of body.split('\n')) {
    const line = raw.trim();
    if (!line) {
      continue;
    }
    const last = blocks[blocks.length - 1];
    if (BULLET.test(line)) {
      const item = line.replace(BULLET, '');
      if (last?.kind === 'list') {
        last.items.push(item);
      } else {
        blocks.push({ kind: 'list', items: [item] });
      }
      continue;
    }
    blocks.push({ kind: 'text', text: line });
  }
  return blocks;
}

/** An advisor turn's text: one paragraph stays plain text, anything longer gets paragraphs and lists. */
export function AnswerText({ text }: { text: string }) {
  const blocks = answerBlocks(text);
  if (blocks.length <= 1 && blocks[0]?.kind !== 'list') {
    return <>{text}</>;
  }
  return (
    <div className="ci-answer">
      {blocks.map((block, i) =>
        block.kind === 'list' ? (
          <ul key={i} className="ci-advice-notes">
            {block.items.map((item, j) => (
              <li key={j}>{item}</li>
            ))}
          </ul>
        ) : (
          <p key={i}>{block.text}</p>
        ),
      )}
    </div>
  );
}
