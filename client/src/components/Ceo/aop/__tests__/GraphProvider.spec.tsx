import { act, render, waitFor } from '@testing-library/react';
import { aop } from 'librechat-data-provider';
import type { CeoCompany } from 'librechat-data-provider';
import { AopGraphProvider, useAopGraph } from '../GraphProvider';
import type { AopGraphContextValue } from '../GraphProvider';

const hostCompany: CeoCompany = {
  id: 'co-persist-test',
  name: 'Bao bì Phú An',
  industry: 'manufacturing',
  region: 'Bình Dương',
  headcount: 148,
  revenueLastYear: 186_400_000_000,
  cashOnHand: 29_000_000_000,
  monthlyFixedCost: 1_200_000_000,
  description: '',
  roles: [],
  createdAt: '2026-12-09T00:00:00.000Z',
  updatedAt: '2026-12-09T00:00:00.000Z',
};
const STORE_KEY = `cos-aop-v1:${hostCompany.id}`;

const row = {
  code: 'TH-01',
  name: 'Thùng carton 3 lớp',
  group: 'Thùng',
  baseVolume: 120000,
  planVolume: 140000,
  netPrice: 8200,
  unitCost: 6100,
};

const preset = aop.buildPreset('phu-an');
const intakeAfterTwoAnswers = (): aop.IntakeV2SessionState => ({
  ...aop.createInitialIntakeV2State(preset),
  stage: 'intake',
  isUserSaved: false,
  answersLog: [
    { key: 'name', questionShort: 'Tên doanh nghiệp', answer: 'Bao bì Phú An' },
    { key: 'revenue', questionShort: 'Doanh thu năm trước', answer: '186 tỷ' },
  ],
});

let api: AopGraphContextValue;
function Probe() {
  api = useAopGraph();
  return (
    <output data-testid="probe">
      {JSON.stringify({
        stage: api.intakeV2.stage,
        answers: api.intakeV2.answersLog.length,
        history: api.company.signedAopHistory.length,
        previous: api.previousVersion?.companyName ?? null,
      })}
    </output>
  );
}

const state = (container: HTMLElement) =>
  JSON.parse(container.querySelector('[data-testid="probe"]')?.textContent ?? '{}') as {
    stage: string;
    answers: number;
    history: number;
    previous: string | null;
  };

function renderProvider() {
  return render(
    <AopGraphProvider hostCompany={hostCompany}>
      <Probe />
    </AopGraphProvider>,
  );
}

function seedLocal(intakeV2: aop.IntakeV2SessionState, extra: Record<string, unknown> = {}) {
  localStorage.setItem(
    STORE_KEY,
    JSON.stringify({ company: preset, batches: [], intakeV2, updatedAtMs: Date.now(), ...extra }),
  );
}

type FetchCall = { url: string; method: string; body?: string };
let calls: FetchCall[];
let resolveGet: (value: unknown) => void;

function mockFetch(getResponse: (() => Promise<unknown>) | null) {
  calls = [];
  global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    calls.push({ url, method, body: init?.body as string | undefined });
    if (method === 'GET') {
      const payload = getResponse ? await getResponse() : null;
      return { ok: payload != null, json: async () => payload } as Response;
    }
    return { ok: true, json: async () => ({}) } as Response;
  }) as unknown as typeof fetch;
}

jest.setTimeout(30_000);

beforeAll(() => {
  // jsdom has no structuredClone, which the intake rebuild uses to copy the company.
  if (typeof globalThis.structuredClone !== 'function') {
    globalThis.structuredClone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
  }
});

beforeEach(() => {
  localStorage.clear();
});

describe('annual plan provider: reload and server sync', () => {
  it('stays on the question being answered after a reload when the server has nothing yet', async () => {
    seedLocal(intakeAfterTwoAnswers());
    mockFetch(async () => ({ company: preset, batches: [] }));
    const { container } = renderProvider();
    await waitFor(() => expect(calls.some((c) => c.method === 'GET')).toBe(true));
    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
    expect(state(container)).toMatchObject({ stage: 'intake', answers: 2 });
  });

  it('ignores a server answer that was requested before a newer local change', async () => {
    seedLocal(intakeAfterTwoAnswers(), { updatedAtMs: 0 });
    const gate = new Promise((resolve) => {
      resolveGet = resolve;
    });
    mockFetch(() => gate);
    const { container } = renderProvider();
    await waitFor(() => expect(calls.some((c) => c.method === 'GET')).toBe(true));

    act(() => {
      api.answerIntakeQuestion('fixedCost', 0.5, '0,5 tỷ', false);
    });
    expect(state(container).answers).toBe(3);

    await act(async () => {
      resolveGet({
        company: preset,
        batches: [],
        intakeV2: { ...aop.createInitialIntakeV2State(preset), stage: 'start' },
        updatedAt: new Date(Date.now() + 60_000).toISOString(),
      });
      await Promise.resolve();
    });
    expect(state(container)).toMatchObject({ stage: 'intake', answers: 3 });
  });

  it('keeps newer work done on this device over an older server copy and sends it up', async () => {
    seedLocal(intakeAfterTwoAnswers(), { updatedAtMs: Date.parse('2026-12-09T10:00:00Z') });
    mockFetch(async () => ({
      company: preset,
      batches: [],
      intakeV2: { ...aop.createInitialIntakeV2State(preset), stage: 'start' },
      updatedAt: '2026-12-09T09:00:00.000Z',
    }));
    const { container } = renderProvider();
    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
    expect(state(container)).toMatchObject({ stage: 'intake', answers: 2 });
    const sent = JSON.parse(calls.find((c) => c.method === 'POST')?.body ?? '{}');
    expect(sent.intakeV2.answersLog).toHaveLength(2);
    expect(sent).not.toHaveProperty('updatedAtMs');
  });

  it('takes the server copy when it is newer than the one on this device', async () => {
    seedLocal(intakeAfterTwoAnswers(), { updatedAtMs: Date.parse('2026-12-09T09:00:00Z') });
    const serverIntake = { ...intakeAfterTwoAnswers(), stage: 'studio' as const, isUserSaved: true };
    mockFetch(async () => ({
      company: preset,
      batches: [],
      intakeV2: serverIntake,
      updatedAt: '2026-12-09T11:00:00.000Z',
    }));
    const { container } = renderProvider();
    await waitFor(() => expect(state(container).stage).toBe('studio'));
  });

  it('keeps the sheet lines through a reload and an edit so the catalog survives', async () => {
    seedLocal(intakeAfterTwoAnswers(), {
      batches: [
        {
          id: 'bat_1',
          sourceName: 'danh-muc.xlsx',
          importedAt: '2026-12-09T08:00:00.000Z',
          rowCount: 1,
          kind: 'tabular',
          tabularRows: [row],
        },
      ],
    });
    mockFetch(null);
    renderProvider();
    act(() => {
      api.answerIntakeQuestion('fixedCost', 0.5, '0,5 tỷ', false);
    });
    const stored = JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}');
    expect(stored.batches[0].tabularRows).toEqual([row]);
    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
    const posted = JSON.parse(calls.filter((c) => c.method === 'POST').at(-1)?.body ?? '{}');
    expect(posted.batches[0].tabularRows).toEqual([row]);
  });
});

describe('annual plan provider: replacing and re-signing keep what was there', () => {
  const confirmedStudio = (): aop.IntakeV2SessionState => {
    const base = aop.createInitialIntakeV2State(preset);
    return {
      ...base,
      stage: 'studio',
      isUserSaved: true,
      summaryConfirmed: true,
      artifacts: { ...base.artifacts, today: { status: 'confirmed', confirmedAt: '09/12/2026' } },
    };
  };
  const otherCompanySheet = {
    ok: true as const,
    extractedFacts: {
      name: { label: 'Tên doanh nghiệp', value: 'Công ty Khác', unit: '', source: 'Từ tệp' },
      revenue: { label: 'Doanh thu năm trước', value: 40, unit: 'tỷ', source: 'Từ tệp' },
    },
    tabularRows: null,
    summaryNote: 'Đã đọc tệp.',
  };

  it('updates the current company without wiping confirmed documents by default', async () => {
    seedLocal(confirmedStudio());
    mockFetch(null);
    const { container } = renderProvider();
    expect(api.fileWouldReplaceCompany(otherCompanySheet)).toBe(true);
    act(() => {
      api.ingestParsedSpreadsheetToStudio('khac.xlsx', otherCompanySheet);
    });
    expect(api.company.name).toBe(preset.name);
    expect(aop.countConfirmedArtifacts(api.intakeV2.artifacts)).toBe(1);
    expect(state(container).previous).toBeNull();
  });

  it('replaces the company only on request, archives the old one and can bring it back', async () => {
    seedLocal(confirmedStudio());
    mockFetch(null);
    const { container } = renderProvider();
    act(() => {
      api.ingestParsedSpreadsheetToStudio('khac.xlsx', otherCompanySheet, { replaceCompany: true });
    });
    expect(api.company.name).toBe('Công ty Khác');
    expect(aop.countConfirmedArtifacts(api.intakeV2.artifacts)).toBe(0);
    expect(state(container).previous).toBe(preset.name);

    let restored = false;
    act(() => {
      restored = api.restorePreviousVersion();
    });
    expect(restored).toBe(true);
    expect(api.company.name).toBe(preset.name);
    expect(aop.countConfirmedArtifacts(api.intakeV2.artifacts)).toBe(1);
  });

  it('keeps the earlier signed baseline when signing again and can go back to it', async () => {
    seedLocal(confirmedStudio());
    mockFetch(null);
    const { container } = renderProvider();
    act(() => api.signAopBaseline('CEO'));
    const first = api.company.signedAopSnapshot?.signedAt;
    expect(state(container).history).toBe(preset.signedAopSnapshot ? 1 : 0);
    const before = state(container).history;
    await new Promise((r) => setTimeout(r, 5));
    act(() => api.signAopBaseline('CEO'));
    expect(state(container).history).toBe(before + 1);
    expect(api.company.signedAopHistory[0]?.signedAt).toBe(first);

    let undone = false;
    act(() => {
      undone = api.undoAopBaseline();
    });
    expect(undone).toBe(true);
    expect(api.company.signedAopSnapshot?.signedAt).toBe(first);
    expect(state(container).history).toBe(before);
  });
});
