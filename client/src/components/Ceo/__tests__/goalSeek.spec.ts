import { aop } from 'librechat-data-provider';
import { goalSeekQuestion } from '../intake/DataChatArtifactView';

function ask(company: aop.CompanyT, text: string): string {
  const out = aop.interpretStudioChatMessage(
    {
      company,
      scenarioId: 'base',
      activeArtifactId: 'data-chat',
      artifacts: aop.makeDefaultArtifactsMap(),
      studioTurns: [],
      showGoalSeekCard: false,
    },
    text,
  );
  return out.studioTurns[out.studioTurns.length - 1].text;
}

describe('goal-seek question on the data and chat document', () => {
  it('uses the company input cost and keeps what the chat parser reads', () => {
    const company = aop.buildPreset('phu-an');
    const question = goalSeekQuestion(company, '2,0');
    expect(question).toBe(
      'Nếu giá giấy cuộn tăng 12% trong quý 2, công ty thu tiền chậm nhất sau bao nhiêu ngày mà vẫn đủ tiền chi tối thiểu 2,0 tháng?',
    );
    const expected = aop.solveDsoGoalSeekText(company, 'base', 0.12, 2, { startM: 4, endM: 6 });
    expect(ask(company, question ?? '')).toContain(expected);
  });

  it('speaks in each industry own words and never of a paper factory elsewhere', () => {
    const retail = goalSeekQuestion(aop.buildPreset('retail-chain'), '1,5');
    expect(retail).toMatch(/^Nếu giá nhập hàng tăng 12% trong quý 2, /);
    for (const id of aop.PRESET_IDS.filter((p) => p !== 'phu-an')) {
      expect(goalSeekQuestion(aop.buildPreset(id), '2,0') ?? '').not.toMatch(/giấy|xưởng/);
    }
  });

  it('asks nothing about collection days when the company has none', () => {
    const company = aop.buildPreset('english-center');
    const hasDso = company.assumptions.some((a) => a.id === 'dso_days');
    expect(goalSeekQuestion(company, '2,0') === null).toBe(!hasDso);
  });
});
