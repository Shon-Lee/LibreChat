import { getDefaultStore } from 'jotai';
import { aop } from 'librechat-data-provider';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ResearchRecord } from '../state';
import { clearResearch, researchAtom, useResearchRecord } from '../store';
import { newRecord, questionQueue } from '../state';
import OpenQuestions, { postureSuggestion } from '../Questions';
import { viewOf } from '../hooks';

const mockEdit = jest.fn();
const mockGraph: {
  company: { scale: undefined };
  result: { company: Pick<aop.CompanyT, 'posture'> };
  [key: string]: unknown;
} = {
  company: { scale: undefined },
  result: { company: {} },
  intakeV2: { facts: aop.makeEmptyFacts(), profile: { unitName: 'tấn' } },
  editIntakeFactInline: mockEdit,
  selectStudioArtifact: jest.fn(),
};

jest.mock('../../aop', () => ({
  useAopGraph: () => mockGraph,
}));

const COMPANY = 'co-questions';

const q = (elementId: aop.ElementId, priority: 1 | 2 | 3, question: string, unit?: string) => ({
  elementId,
  question,
  acceptsRange: true,
  priority,
  why: `Cần cho ${elementId}.`,
  ...(unit ? { unit } : {}),
});

const QUESTIONS: aop.OpenQuestion[] = [
  q('D5', 2, 'Một khách hàng chiếm tối đa bao nhiêu phần trăm doanh thu thì anh/chị thấy ổn?', '%'),
  q('D2', 1, 'Năm tới anh/chị chịu lỗ tối đa bao nhiêu?', 'tỷ đồng'),
  q('D3', 1, 'Công ty cần giữ ít nhất mấy tháng tiền mặt?', 'tháng'),
];

function doneRecord(
  questions: aop.OpenQuestion[],
  patch: Partial<ResearchRecord> = {},
): ResearchRecord {
  const dossier: aop.Dossier = {
    id: 'dossier-1',
    host: 'example.com',
    companyName: 'Công ty thử',
    industry: { label: 'Thép' } as aop.Dossier['industry'],
    createdAt: '2026-12-10T00:00:00.000Z',
    items: [],
    openQuestions: questions,
    failures: [],
  };
  return {
    ...newRecord('https://example.com', 'example.com', 0),
    status: 'done',
    dossier,
    ...patch,
  };
}

function Harness() {
  const rec = useResearchRecord(COMPANY);
  return rec ? <OpenQuestions view={viewOf(COMPANY, rec)} docId="sheet-7" /> : null;
}

const asked = (text: string) => screen.queryByText(text, { selector: '.rs-question-text' });

const seed = (rec: ResearchRecord) =>
  act(() => {
    getDefaultStore().set(researchAtom, { [COMPANY]: rec });
  });

afterEach(() => {
  clearResearch(COMPANY);
  mockEdit.mockReset();
  mockGraph.result = { company: {} };
});

describe('open questions queue', () => {
  it('asks priority 1 first, in the dossier order within a priority', () => {
    const queue = questionQueue(QUESTIONS, doneRecord(QUESTIONS), false);
    expect(queue.current?.elementId).toBe('D2');
    expect(queue.waiting).toBe(2);
  });

  it('never asks a listed company for C3, C5 or C6, nor an element the read left unread', () => {
    const asked = [
      q('C3', 1, 'Công ty có bao nhiêu người?'),
      q('C6', 1, 'Doanh thu năm ngoái?'),
      ...QUESTIONS,
    ];
    const rec = doneRecord(asked, {
      failures: [{ group: 'regulation', message: 'Chưa đọc được.', elementIds: ['D2'] }],
    });
    const queue = questionQueue(asked, rec, true);
    expect(queue.current?.elementId).toBe('D3');
    expect(queue.waiting).toBe(1);
  });
});

describe('"Để sau"', () => {
  it('puts the question aside, shows the next one, and can ask the deferred ones again', () => {
    seed(doneRecord(QUESTIONS));
    render(<Harness />);
    expect(asked(QUESTIONS[1].question)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Để sau' }));
    expect(asked(QUESTIONS[1].question)).not.toBeInTheDocument();
    expect(asked(QUESTIONS[2].question)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Để sau' }));
    fireEvent.click(screen.getByRole('button', { name: 'Để sau' }));
    const again = screen.getByRole('button', { name: 'Hỏi lại câu để sau (3)' });
    fireEvent.click(again);
    expect(asked(QUESTIONS[1].question)).toBeInTheDocument();
  });

  it('keeps a range answer as typed and moves on without asking it twice', () => {
    seed(doneRecord(QUESTIONS));
    render(<Harness />);
    fireEvent.change(screen.getByLabelText(QUESTIONS[1].question), {
      target: { value: '8 đến 12' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));

    const rec = getDefaultStore().get(researchAtom)[COMPANY];
    const answer = Object.values(rec.answers)[0];
    expect(answer).toMatchObject({ elementId: 'D2', low: 8, high: 12, text: '8 đến 12 tỷ đồng' });
    expect(asked(QUESTIONS[1].question)).not.toBeInTheDocument();
    expect(asked(QUESTIONS[2].question)).toBeInTheDocument();
  });

  it('refuses a numeric answer with no number and keeps what was typed', () => {
    seed(doneRecord(QUESTIONS));
    render(<Harness />);
    const box = screen.getByLabelText(QUESTIONS[1].question);
    fireEvent.change(box, { target: { value: 'chưa rõ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Gõ một số hoặc một khoảng');
    expect(box).toHaveValue('chưa rõ');
  });
});

const D2_SUGGESTED = {
  id: 'D2',
  label: 'Mức lỗ tối đa chấp nhận',
  value: 2.5e12,
  unit: 'dong',
  prov: {
    status: 'inferred',
    basis: 'gợi ý: 25% của lãi ròng trung bình 3 năm (10.000 tỷ)',
    cite: 'C6',
  },
  suggested: true,
  mappedTo: 't2',
} as const;

const withPosture = (items: aop.PostureItemT[]): Pick<aop.CompanyT, 'posture'> =>
  ({ posture: { items, notes: [], tolerances: {} } }) as unknown as Pick<aop.CompanyT, 'posture'>;

describe('D2 to D5: the engine suggests first, the owner edits', () => {
  it('turns a suggested limit into the owner unit, with the reason the engine gives', () => {
    const s = postureSuggestion(withPosture([D2_SUGGESTED]), 'D2');
    expect(s).toEqual({
      draft: '2.500',
      unit: 'tỷ đồng',
      line: '2.500 tỷ đồng, 25% của lãi ròng trung bình 3 năm (10.000 tỷ)',
    });
    const d5 = postureSuggestion(
      withPosture([{ ...D2_SUGGESTED, id: 'D5', value: 0.25, unit: 'ratio', mappedTo: 't4' }]),
      'D5',
    );
    expect(d5?.line).toBe('25%, 25% của lãi ròng trung bình 3 năm (10.000 tỷ)');
  });

  it('has no suggestion once the owner set the level, or when the engine has none', () => {
    expect(
      postureSuggestion(withPosture([{ ...D2_SUGGESTED, suggested: false }]), 'D2'),
    ).toBeNull();
    expect(postureSuggestion(withPosture([]), 'D3')).toBeNull();
    expect(postureSuggestion(withPosture([D2_SUGGESTED]), 'C3')).toBeNull();
  });

  it('shows the suggestion filled in and labelled, and Lưu keeps it as the owner answer', () => {
    mockGraph.result = { company: withPosture([D2_SUGGESTED]) };
    seed(doneRecord(QUESTIONS));
    render(<Harness />);
    expect(asked('Năm tới anh/chị chịu lỗ tối đa bao nhiêu?')).toBeInTheDocument();
    expect(screen.getByText('gợi ý')).toBeInTheDocument();
    expect(
      screen.getByText(/^2\.500 tỷ đồng, 25% của lãi ròng trung bình 3 năm/),
    ).toBeInTheDocument();
    const input = screen.getByLabelText('Năm tới anh/chị chịu lỗ tối đa bao nhiêu?');
    expect(input).toHaveValue('2.500');

    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    const answers = Object.values(getDefaultStore().get(researchAtom)[COMPANY].answers);
    expect(answers).toEqual([
      expect.objectContaining({ elementId: 'D2', low: 2500, high: 2500, unit: 'tỷ đồng' }),
    ]);
    expect(asked('Năm tới anh/chị chịu lỗ tối đa bao nhiêu?')).not.toBeInTheDocument();
  });

  it('lets the owner put a suggested question aside, and asks blank when there is no suggestion', () => {
    mockGraph.result = { company: withPosture([D2_SUGGESTED]) };
    seed(doneRecord(QUESTIONS));
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Để sau' }));
    expect(asked('Công ty cần giữ ít nhất mấy tháng tiền mặt?')).toBeInTheDocument();
    expect(screen.queryByText('gợi ý')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Công ty cần giữ ít nhất mấy tháng tiền mặt?')).toHaveValue('');
  });
});
