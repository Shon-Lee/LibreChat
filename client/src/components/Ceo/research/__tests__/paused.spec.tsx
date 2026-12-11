import { aop } from 'librechat-data-provider';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ResearchRecord } from '../state';
import type { ResearchView } from '../hooks';
import { applyEvent, applySnapshot, isPaused, newRecord, startRetry } from '../state';
import ResearchProgress, { FailureLines } from '../Progress';
import { viewOf } from '../hooks';

jest.mock('../../aop', () => ({ useAopGraph: () => ({}) }));

const PAUSE: aop.DossierFailure = {
  group: 'company',
  message: aop.AI_QUOTA_REASON,
  elementIds: ['C5', 'C6'],
  code: aop.AI_QUOTA_CODE,
};
const PAUSE_SYNTH: aop.DossierFailure = {
  group: 'synthesis',
  message: aop.AI_QUOTA_REASON,
  elementIds: ['A1'],
  code: aop.AI_QUOTA_CODE,
};
const BROKEN: aop.DossierFailure = {
  group: 'industry',
  message: 'Chưa đọc được tình hình ngành lần này.',
  elementIds: ['B1'],
};

const found: aop.DossierItem = { elementId: 'B5', status: 'sourced', summary: 'Dòng B5.' };

function stopped(failures: aop.DossierFailure[]): ResearchRecord {
  const rec = applyEvent(newRecord('https://pnj.com.vn', 'pnj.com.vn', 0), {
    type: 'item',
    item: found,
  });
  return { ...rec, status: 'done', finishedAt: 1000, failures };
}

function show(rec: ResearchRecord, over: Partial<ResearchView> = {}) {
  const view = { ...viewOf('co-paused', rec), retry: jest.fn(), retryAll: jest.fn(), ...over };
  render(<ResearchProgress view={view} />);
  return view;
}

describe('research stopped by the paused AI service', () => {
  it('says the reason once at the top and keeps what was already found', () => {
    show(stopped([PAUSE, PAUSE_SYNTH]));
    expect(screen.getAllByText(aop.AI_QUOTA_REASON)).toHaveLength(1);
    const top = document.querySelector('[data-research-paused]') as HTMLElement;
    expect(top).toHaveTextContent(aop.AI_QUOTA_REASON);
    expect(screen.getByText('Chưa tìm xong hồ sơ pnj.com.vn')).toBeInTheDocument();
    expect(screen.getByText(/Đã có 1 trên 87 mục/)).toBeInTheDocument();
    expect(document.querySelector('[data-group="B"] .rs-group-count')).toHaveTextContent('1/');
  });

  it('marks the unrun steps "chưa chạy" with no retry of their own', () => {
    show(stopped([PAUSE, PAUSE_SYNTH]));
    for (const step of ['company', 'synthesis']) {
      const row = document.querySelector(`[data-step="${step}"]`) as HTMLElement;
      expect(row).toHaveAttribute('data-paused', 'true');
      expect(row).toHaveTextContent('chưa chạy');
      expect(within(row).queryByRole('button')).toBeNull();
    }
  });

  it('keeps the retry of a step that failed for another reason', () => {
    show(stopped([PAUSE, BROKEN]));
    const row = document.querySelector('[data-step="industry"]') as HTMLElement;
    expect(row).not.toHaveAttribute('data-paused');
    expect(row).toHaveTextContent(BROKEN.message);
    expect(within(row).getByRole('button', { name: /Thử lại bước/ })).toBeInTheDocument();
  });

  it('offers one rerun of what did not run', () => {
    const view = show(stopped([PAUSE]));
    fireEvent.click(screen.getByRole('button', { name: 'Chạy lại phần chưa chạy' }));
    expect(view.retryAll).toHaveBeenCalledTimes(1);
    expect(view.retry).not.toHaveBeenCalled();
  });

  it('leaves no "Thử lại" on a failure line the pause left', () => {
    const rec = stopped([PAUSE, BROKEN]);
    render(<FailureLines view={viewOf('co-paused', rec)} />);
    const lines = screen.getAllByRole('listitem');
    expect(within(lines[0]).queryByRole('button')).toBeNull();
    expect(within(lines[1]).getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
  });

  it('a whole run stopped by the pause shows the top line in place of the error and its retry', () => {
    const rec = applyEvent(
      newRecord('https://pnj.com.vn', 'pnj.com.vn', 0),
      { type: 'error', message: aop.AI_QUOTA_REASON, code: aop.AI_QUOTA_CODE },
      1000,
    );
    expect(rec.paused).toBe(true);
    show(rec);
    expect(screen.getAllByText(aop.AI_QUOTA_REASON)).toHaveLength(1);
    expect(document.querySelector('.rs-error')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
  });

  it('any other error keeps its message and "Thử lại"', () => {
    const rec = applyEvent(
      newRecord('https://pnj.com.vn', 'pnj.com.vn', 0),
      { type: 'error', message: 'Chưa tìm được thông tin nào lần này.' },
      1000,
    );
    expect(isPaused(rec)).toBe(false);
    show(rec);
    expect(document.querySelector('[data-research-paused]')).toBeNull();
    expect(screen.getByText('Chưa tìm được thông tin nào lần này.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
  });
});

describe('the pause in the record', () => {
  const base = () => newRecord('https://pnj.com.vn', 'pnj.com.vn', 0);

  it('a reloaded job that ended on the pause is paused', () => {
    const rec = applySnapshot(base(), {
      id: 'job-1',
      status: 'error',
      steps: [],
      items: [],
      errorMessage: aop.AI_QUOTA_REASON,
      errorCode: aop.AI_QUOTA_CODE,
      failures: [PAUSE],
    });
    expect(rec.status).toBe('error');
    expect(isPaused(rec)).toBe(true);
  });

  it('is not paused while running, and a rerun clears it', () => {
    const rec = stopped([PAUSE]);
    expect(isPaused(rec)).toBe(true);
    const again = startRetry({ ...rec, paused: true }, ['company']);
    expect(again.paused).toBe(false);
    expect(isPaused(again)).toBe(false);
  });
});
