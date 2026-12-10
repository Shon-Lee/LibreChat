import {
  ZERO_COMPANY_DRAFT_ID,
  buildPreset,
  createInitialIntakeV2State,
  interpretStudioChatMessage,
  isZeroCompanyDraftId,
  sanitizeAiAdviseRequest,
  sanitizeCompanyPii,
  sanitizeIntakeV2Session,
  stripPersonalInfo,
} from '../index';

describe('CEO OS 4-category PII sanitizer (pii.ts)', () => {
  it('strips personal images, emails, phone numbers, and labeled, honorific, role-prefixed or standalone Vietnamese personal full names', () => {
    const sample =
      'Gặp Nguyễn Văn An hoặc CEO Lê Minh Hoàng, liên hệ chị Lan qua 0909 123 456, email an.nguyen@gmail.com và ảnh avatar-ceo.jpg';
    const res = stripPersonalInfo(sample);
    expect(res.strippedCategories).toEqual(
      expect.arrayContaining(['hình ảnh cá nhân', 'email cá nhân', 'số điện thoại', 'tên cá nhân']),
    );
    expect(res.cleaned).not.toContain('Nguyễn Văn An');
    expect(res.cleaned).not.toContain('Lê Minh Hoàng');
    expect(res.cleaned).not.toContain('chị Lan');
    expect(res.cleaned).not.toContain('0909');
    expect(res.cleaned).not.toContain('an.nguyen@gmail.com');
    expect(res.cleaned).not.toContain('avatar-ceo.jpg');
  });

  it('preserves Vietnamese company names, preset brands, cities, street addresses and anh/chị pronouns without false positives', () => {
    const text =
      'Công ty TNHH Nguyễn Hoàng, Bao Bì Phú An, Xưởng Gỗ Minh Long, Cửa hàng Minh Tâm và Học viện Anh ngữ Sao Khuê tại TP Hồ Chí Minh, đường Nguyễn Văn Linh, Bình Dương; tổng nhân sự hiện tại: anh/chị đã nói, anh/chị đang xem lại trần năng lực.';
    const res = stripPersonalInfo(text);
    expect(res.strippedCategories).toEqual([]);
    expect(res.cleaned).toContain('Công ty TNHH Nguyễn Hoàng');
    expect(res.cleaned).toContain('Bao Bì Phú An');
    expect(res.cleaned).toContain('Xưởng Gỗ Minh Long');
    expect(res.cleaned).toContain('Cửa hàng Minh Tâm');
    expect(res.cleaned).toContain('Học viện Anh ngữ Sao Khuê');
    expect(res.cleaned).toContain('TP Hồ Chí Minh');
    expect(res.cleaned).toContain('đường Nguyễn Văn Linh');
    expect(res.cleaned).toContain('tổng nhân sự hiện tại: anh/chị đã nói');
  });

  it('sanitizes studioTurns, profile, answersLog, company memory and advise requests before storage or AI calls', () => {
    const preset = buildPreset('phu-an');
    const session = createInitialIntakeV2State(preset);
    const dirtySession = {
      ...session,
      studioTurns: [
        {
          role: 'user' as const,
          artifactId: 'today' as const,
          text: 'Hỏi giúp Trần Thị Bích Ngọc qua bngoc@yahoo.com, SĐT 0912345678, kèm scan.png',
        },
      ],
      answersLog: [
        {
          key: 'revenue' as const,
          questionShort: 'Doanh thu',
          answer: '15 tỷ (kế toán Phạm Quốc Bảo gửi qua bao.pq@cty.vn)',
        },
      ],
    };
    const cleanedSession = sanitizeIntakeV2Session(dirtySession);
    expect(cleanedSession.studioTurns[0].text).not.toContain('Trần Thị Bích Ngọc');
    expect(cleanedSession.studioTurns[0].text).not.toContain('bngoc@yahoo.com');
    expect(cleanedSession.studioTurns[0].text).not.toContain('0912345678');
    expect(cleanedSession.studioTurns[0].text).not.toContain('scan.png');
    expect(cleanedSession.answersLog[0].answer).toContain('15 tỷ');
    expect(cleanedSession.answersLog[0].answer).not.toContain('Phạm Quốc Bảo');
    expect(cleanedSession.answersLog[0].answer).not.toContain('bao.pq@cty.vn');
    expect(cleanedSession.strippedCategories).toEqual(
      expect.arrayContaining(['hình ảnh cá nhân', 'email cá nhân', 'số điện thoại', 'tên cá nhân']),
    );

    const dirtyCompany = sanitizeCompanyPii({
      ...preset,
      memory: {
        overrides: [
          {
            nodeId: 'dso_days',
            value: 45,
            by: 'CEO',
            at: '2026-12-09',
            reason: 'Theo anh Tuấn 0988777666',
          },
        ],
        decisions: [
          { id: 'd1', at: '2026-12-09', text: 'Gửi tuan@abc.vn duyệt', snapshotHash: 'h' },
        ],
        notes: [{ id: 'n1', text: 'Ảnh hợp đồng hopdong.jpg' }],
        tasks: [
          {
            id: 't1',
            title: 'Nhắc Nguyễn Văn An thu nợ',
            assignee: 'anh Hùng',
            due: '2026-12-20',
            status: 'open',
          },
        ],
      },
    });
    const dump = JSON.stringify(dirtyCompany.memory);
    expect(dump).not.toContain('0988777666');
    expect(dump).not.toContain('tuan@abc.vn');
    expect(dump).not.toContain('hopdong.jpg');
    expect(dump).not.toContain('Nguyễn Văn An');
    expect(dump).not.toContain('anh Hùng');

    const cleanAdvise = sanitizeAiAdviseRequest({
      question: 'Vì sao lãi ròng thấp? Email tôi là ceo@myshop.vn, tôi là Vũ Đức Minh, 0903111222',
      context: {
        numbers: [{ label: 'Doanh thu', text: '20 tỷ' }],
        trace: ['Ghi chú từ anh Khoa'],
        sources: ['tệp scan.jpeg'],
      },
    });
    expect(cleanAdvise.question).toContain('Vì sao lãi ròng thấp?');
    expect(cleanAdvise.question).not.toContain('ceo@myshop.vn');
    expect(cleanAdvise.question).not.toContain('Vũ Đức Minh');
    expect(cleanAdvise.question).not.toContain('0903111222');
    expect(cleanAdvise.context.trace[0]).not.toContain('anh Khoa');
    expect(cleanAdvise.context.sources[0]).not.toContain('scan.jpeg');
  });

  it('strips PII inside interpretStudioChatMessage user turns and identifies zero-company draft IDs', () => {
    const preset = buildPreset('phu-an');
    const session = createInitialIntakeV2State(preset);
    const mutated = interpretStudioChatMessage(
      {
        company: preset,
        scenarioId: 'base',
        activeArtifactId: 'today',
        artifacts: session.artifacts,
        studioTurns: [],
        showGoalSeekCard: true,
      },
      'Đổi giả định thu tiền 45 ngày, nhắn kết quả về boss@factory.vn hoặc 0911222333',
    );
    const userTurns = mutated.studioTurns.filter((t) => t.role === 'user');
    expect(userTurns[0]?.text).not.toContain('boss@factory.vn');
    expect(userTurns[0]?.text).not.toContain('0911222333');
    expect(isZeroCompanyDraftId(ZERO_COMPANY_DRAFT_ID)).toBe(true);
    expect(isZeroCompanyDraftId('')).toBe(true);
    expect(isZeroCompanyDraftId('65f000000000000000000002')).toBe(false);
  });
});
