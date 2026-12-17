import { render } from '@testing-library/react';
import { AnswerText, answerBlocks } from '../intake/Answer';

const INLINE =
  'Kế hoạch hiện không lỗ: lãi ròng năm kế hoạch 1,6 tỷ. Câu hỏi này giúp kiểm tra con số đó có sát thực tế không. - Doanh thu 29,4 tỷ trừ giá vốn 22,8 tỷ còn lãi gộp 6,6 tỷ. - Sau khi trừ chi phí vận hành 4,6 tỷ, kế hoạch còn lãi ròng 1,6 tỷ. Khấu hao và lãi vay chưa được tính.';

describe('advisor answer text', () => {
  it('reads line breaks and "- " lines as paragraphs and a list', () => {
    expect(answerBlocks('Mở đầu.\n- Một\n- Hai\n\nKết luận.')).toEqual([
      { kind: 'text', text: 'Mở đầu.' },
      { kind: 'list', items: ['Một', 'Hai'] },
      { kind: 'text', text: 'Kết luận.' },
    ]);
  });

  it('splits a bullet run the model wrote inline after a sentence, but not a range', () => {
    const blocks = answerBlocks(INLINE);
    expect(blocks[0]).toEqual({
      kind: 'text',
      text: 'Kế hoạch hiện không lỗ: lãi ròng năm kế hoạch 1,6 tỷ. Câu hỏi này giúp kiểm tra con số đó có sát thực tế không.',
    });
    expect(blocks[1].kind).toBe('list');
    expect(blocks[1].kind === 'list' && blocks[1].items).toHaveLength(2);
    expect(answerBlocks('Doanh thu 10 - 20 tỷ là bình thường.')).toEqual([
      { kind: 'text', text: 'Doanh thu 10 - 20 tỷ là bình thường.' },
    ]);
  });

  it('renders a real list, and markup in the text stays text', () => {
    const { container } = render(<AnswerText text={'Ý chính:\n- <b>Một</b>\n- Hai'} />);
    const items = container.querySelectorAll('ul > li');
    expect(items).toHaveLength(2);
    expect(items[0].textContent).toBe('<b>Một</b>');
    expect(container.querySelector('b')).toBeNull();
    expect(container.querySelector('p')?.textContent).toBe('Ý chính:');
  });

  it('a one-paragraph answer stays plain text', () => {
    const { container } = render(<AnswerText text="Chỉ một câu." />);
    expect(container.innerHTML).toBe('Chỉ một câu.');
  });

  it('renders headings, quotes, ordered lists, pipe tables, inline bold/code, and proportional bars safely', () => {
    const md = [
      '## Tóm tắt nhanh',
      '> Tiền mặt đang ở **ngưỡng sát**, nên giữ `2,5 tháng`.',
      '- Doanh thu: 25,0 tỷ',
      '- Lãi gộp: 5,6 tỷ',
      '1. Kiểm tra công nợ',
      '2. Rà chi cố định',
      '| Kịch bản | Doanh thu | Lãi ròng |',
      '| --- | ---: | ---: |',
      '| Chuẩn | 25,0 tỷ | 2,9 tỷ |',
    ].join('\n');
    const { container } = render(<AnswerText text={md} />);
    expect(container.querySelector('h3.ci-md-h2')?.textContent).toBe('Tóm tắt nhanh');
    expect(container.querySelector('blockquote.ci-md-quote strong')?.textContent).toBe(
      'ngưỡng sát',
    );
    expect(container.querySelector('code.ci-md-code')?.textContent).toBe('2,5 tháng');
    expect(container.querySelectorAll('.ci-inline-meter')).toHaveLength(2);
    expect(container.querySelectorAll('ol.ci-md-olist > li')).toHaveLength(2);
    expect(container.querySelectorAll('table.ci-md-table tbody tr')).toHaveLength(1);
  });
});
