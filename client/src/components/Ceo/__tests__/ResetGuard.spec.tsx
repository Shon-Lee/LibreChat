import { aop } from 'librechat-data-provider';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ResetSubject } from '../intake/ResetGuard';
import { hasWorkToLose, useResetGuard } from '../intake/ResetGuard';

const COMPANY = 'Bao Bì Phú An';

function withConfirmed(count: number): aop.IntakeV2SessionState {
  const base = aop.createInitialIntakeV2State();
  const artifacts = { ...base.artifacts };
  for (const id of aop.ARTIFACT_IDS.slice(0, count)) {
    artifacts[id] = { status: 'confirmed', confirmedAt: '2026-12-10T08:00:00.000Z' };
  }
  return { ...base, stage: 'studio', artifacts };
}

function Harness({ subject, onReset }: { subject: ResetSubject; onReset: () => void }) {
  const reset = useResetGuard(subject);
  return (
    <>
      <button type="button" onClick={() => reset.guard(onReset)}>
        + Mới
      </button>
      {reset.dialog}
    </>
  );
}

function setup(subject: Partial<ResetSubject> = {}) {
  const onReset = jest.fn();
  render(
    <Harness
      subject={{
        companyName: COMPANY,
        intakeV2: withConfirmed(3),
        previousVersion: null,
        ...subject,
      }}
      onReset={onReset}
    />,
  );
  const opener = screen.getByRole('button', { name: '+ Mới' });
  opener.focus();
  fireEvent.click(opener);
  return { onReset, opener };
}

describe('confirm before starting a new set of documents', () => {
  it('starts straight away when nothing has been typed, answered or confirmed', () => {
    const fresh = aop.createInitialIntakeV2State();
    expect(hasWorkToLose(fresh)).toBe(false);
    const { onReset } = setup({ intakeV2: fresh });
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('names how many confirmed documents leave the screen and keeps them by default', () => {
    const { onReset, opener } = setup();
    const dialog = screen.getByRole('alertdialog', { name: 'Bắt đầu bộ tài liệu mới?' });
    expect(dialog).toHaveAccessibleDescription(
      `3/${aop.TOTAL_ARTIFACTS} tài liệu đã chốt của ${COMPANY} sẽ rời khỏi màn này. Bản này được cất làm bản trước trên máy này, lấy lại được trong Sổ sách.`,
    );
    const keep = screen.getByRole('button', { name: `Giữ ${COMPANY}` });
    expect(keep).toHaveFocus();
    expect(onReset).not.toHaveBeenCalled();

    fireEvent.click(keep);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(onReset).not.toHaveBeenCalled();
    expect(opener).toHaveFocus();
  });

  it('keeps the work on Escape and on a click outside the dialog', () => {
    const { onReset, opener } = setup();
    fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();

    fireEvent.click(opener);
    const backdrop = screen.getByRole('alertdialog').parentElement as HTMLElement;
    fireEvent.mouseDown(backdrop);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(onReset).not.toHaveBeenCalled();
  });

  it('keeps Tab inside the two choices', () => {
    setup();
    const dialog = screen.getByRole('alertdialog');
    const keep = screen.getByRole('button', { name: `Giữ ${COMPANY}` });
    const reset = screen.getByRole('button', { name: 'Bắt đầu bộ mới' });
    fireEvent.keyDown(dialog, { key: 'Tab' });
    expect(reset).toHaveFocus();
    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true });
    expect(keep).toHaveFocus();
  });

  it('runs the reset once after the owner chooses a new set', () => {
    const { onReset } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu bộ mới' }));
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('warns that the one stored earlier version will be lost for good', () => {
    setup({
      previousVersion: {
        companyName: 'Gỗ Minh Phát',
        archivedAt: '2026-12-09T08:00:00.000Z',
        confirmedDocs: 4,
      },
    });
    expect(
      screen.getByText(
        'Máy chỉ giữ một bản trước, nên bản Gỗ Minh Phát cất ngày 09/12/2026 cùng 4 tài liệu đã chốt sẽ mất hẳn.',
      ),
    ).toBeInTheDocument();
  });

  it('speaks of answers when nothing is confirmed yet', () => {
    const base = aop.createInitialIntakeV2State();
    setup({
      intakeV2: {
        ...base,
        stage: 'intake',
        answersLog: [{ key: 'revenue', questionShort: 'Doanh thu', answer: '100 đến 250 tỷ' }],
      },
    });
    expect(screen.getByRole('alertdialog')).toHaveAccessibleDescription(
      `Các câu trả lời đã nhập của ${COMPANY} sẽ rời khỏi màn này. Bản này được cất làm bản trước trên máy này, lấy lại được trong Sổ sách.`,
    );
  });
});
