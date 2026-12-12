import { aop } from 'librechat-data-provider';
import { render, screen } from '@testing-library/react';
import MonthCashCard from '../intake/MonthCashCard';

const mockGraph = {
  intakeV2: { monthCash: {}, facts: aop.makeEmptyFacts() },
  answerMonthCash: jest.fn(),
};
jest.mock('../aop', () => ({ useAopGraph: () => mockGraph }));

const CASH_ASK = 'Hôm nay trong tài khoản và két còn khoảng bao nhiêu tiền?';
const SPEND_ASK =
  'Mỗi tháng công ty chi khoảng bao nhiêu cho lương, tiền thuê, điện nước và lãi vay?';

describe('"Tiền tháng này" for a company with no cash figure', () => {
  it('asks for cash itself when nothing else asks for it', () => {
    render(<MonthCashCard />);
    expect(screen.getByText(CASH_ASK)).toBeInTheDocument();
  });

  it('waits for the answer the advisor column asks for, and asks it no second time', () => {
    render(<MonthCashCard cashInChat />);
    expect(screen.queryByText(CASH_ASK)).not.toBeInTheDocument();
    expect(screen.getByText('Chờ anh/chị trả lời ở cột Quân sư')).toBeInTheDocument();
    expect(screen.getByText(SPEND_ASK)).toBeInTheDocument();
  });
});
