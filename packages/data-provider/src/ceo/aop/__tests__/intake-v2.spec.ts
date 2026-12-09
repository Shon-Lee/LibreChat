import * as aop from '../index';

describe('CEO OS Chat-First Intake v2 shared engine (PII, hostname, CSV, 11 artifacts, month-span goalSeek)', () => {
  it('strips all 4 PII categories (personal images, personal emails, phone numbers, personal names)', () => {
    const raw =
      'Xưởng gỗ Bình Dương. Chủ xưởng: Nguyễn Văn Hùng, liên hệ chị Trần Thu Hà, SĐT: 0909 123 456, email hung.nguyen@gmail.com, ảnh chân dung avatar_ceo.jpg và <img src="https://example.com/staff.png" />';
    const res = aop.stripPersonalInfo(raw);
    expect(res.strippedCategories).toEqual(
      expect.arrayContaining([
        'hình ảnh cá nhân',
        'email cá nhân',
        'số điện thoại',
        'tên cá nhân',
      ]),
    );
    expect(res.cleaned).not.toContain('0909 123 456');
    expect(res.cleaned).not.toContain('hung.nguyen@gmail.com');
    expect(res.cleaned).not.toContain('avatar_ceo.jpg');
    expect(res.cleaned).not.toContain('staff.png');
    expect(res.cleaned).not.toContain('Nguyễn Văn Hùng');
    expect(res.cleaned).not.toContain('Trần Thu Hà');
    expect(res.cleaned).toContain('Xưởng gỗ Bình Dương');
  });

  it('matches URL hostnames strictly and never misidentifies query parameters', () => {
    expect(aop.extractUrlHostname('https://www.baobiphuan.vn/gioi-thieu')).toBe('baobiphuan.vn');
    expect(aop.extractUrlHostname('https://unknown.vn/?ref=baobiphuan.vn')).toBe('unknown.vn');
    expect(aop.DEMO_WEBSITE_PROFILES[aop.extractUrlHostname('https://unknown.vn/?ref=baobiphuan.vn')!]).toBeUndefined();
  });

  it('parses quoted Vietnamese decimal commas and preserves 0 values in summary CSVs while rejecting unrelated headers', () => {
    const horizontalQuoted = [
      'Tên doanh nghiệp,Doanh thu năm trước,Tỷ lệ lãi gộp,Chi phí cố định,Tiền mặt,Công nợ phải thu,Nhân sự,Sản lượng',
      'Cửa hàng Gia Minh,"3,5","24,5","0,08",0,0,0,"1,2"',
    ].join('\n');

    const parsed = aop.parseIntakeSpreadsheetText('so-nam-2026.csv', horizontalQuoted);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.extractedFacts.name?.value).toBe('Cửa hàng Gia Minh');
      expect(parsed.extractedFacts.revenue?.value).toBe(3.5);
      expect(parsed.extractedFacts.grossMargin?.value).toBe(24.5);
      expect(parsed.extractedFacts.fixedCost?.value).toBe(0.08);
      expect(parsed.extractedFacts.cash?.value).toBe(0);
      expect(parsed.extractedFacts.wc?.value).toBe(0);
      expect(parsed.extractedFacts.staff?.value).toBe(0);
      expect(parsed.extractedFacts.volume?.value).toBe(1.2);
    }

    const unrelated = aop.parseIntakeSpreadsheetText(
      'random.csv',
      'Vendor,City,Zip\nAcme,HCMC,70000',
    );
    expect(unrelated.ok).toBe(false);
  });

  it('keeps threshold reason and label synchronized when customizing cash runway or ratio limits', () => {
    const phuan = aop.buildPreset('phu-an');
    const t1 = phuan.thresholds.find((t) => t.id === 't1')!;
    const updated = aop.withThresholdLimit(t1, 2.5);
    expect(updated.limit).toBe(2.5);
    expect(updated.reason).toContain('2,5 tháng');
    expect(updated.reason).not.toMatch(/\b2 tháng\b/);
  });

  it('solves canonical [startM, endM] month-span DSO goalSeek identically across all 6 full-year phrasings and differentiates partial quarters', () => {
    const phuan = aop.buildPreset('phu-an');
    const fullYearPhrases = [
      'Nếu giá giấy tăng 12% từ quý 1, khách cần trả tiền trong bao nhiêu ngày để đủ tiền chi 2,1 tháng?',
      'Nếu giá giấy tăng 12% bắt đầu từ quý 1, khách cần trả tiền trong bao nhiêu ngày để đủ tiền chi 2,1 tháng?',
      'Nếu giá giấy tăng 12% từ quý 1 đến quý 4, khách cần trả tiền trong bao nhiêu ngày để đủ tiền chi 2,1 tháng?',
      'Nếu giá giấy tăng 12% từ tháng 1 đến tháng 12, khách cần trả tiền trong bao nhiêu ngày để đủ tiền chi 2,1 tháng?',
      'Nếu giá giấy tăng 12% T1-T12, khách cần trả tiền trong bao nhiêu ngày để đủ tiền chi 2,1 tháng?',
      'Nếu giá giấy tăng 12%, khách cần trả tiền trong bao nhiêu ngày để đủ tiền chi 2,1 tháng?',
    ];

    for (const q of fullYearPhrases) {
      const span = aop.parseGoalSeekMonthSpan(q);
      expect(span).toEqual({ startM: 1, endM: 12 });
      const text = aop.solveDsoGoalSeekText(phuan, 'base', 0.12, 2.1, span);
      expect(text).toContain('tối đa 38 ngày');
      expect(text).toContain('38,1 ngày');
    }

    const q2Span = aop.parseGoalSeekMonthSpan('giá giấy tăng 12% trong quý 2');
    expect(q2Span).toEqual({ startM: 4, endM: 6 });
    const q2Text = aop.solveDsoGoalSeekText(phuan, 'base', 0.12, 2.0, q2Span);
    expect(q2Text).toContain('Quý 2 (T4-T6)');
    expect(q2Text).toContain('tối đa 43 ngày');

    const q4Span = aop.parseGoalSeekMonthSpan('giá giấy tăng 12% trong quý 4');
    expect(q4Span).toEqual({ startM: 10, endM: 12 });
    const q4Text = aop.solveDsoGoalSeekText(phuan, 'base', 0.12, 2.0, q4Span);
    expect(q4Text).toContain('Quý 4 (T10-T12)');
    expect(q4Text).toContain('tối đa 44 ngày');
  });

  it('handles studio chat mutations: goalSeek while questioning, free-text build answers, and Sheet 4 Q1 priority updates during reviewing/confirmed', () => {
    const phuan = aop.buildPreset('phu-an');
    const artifacts = aop.makeDefaultArtifactsMap();
    artifacts['data-chat'] = { status: 'questioning' };

    // 1. Goal-seek while data-chat is still in questioning auto-opens data-chat to reviewing and answers accurately
    const gsTurn = aop.interpretStudioChatMessage(
      {
        company: phuan,
        scenarioId: 'base',
        activeArtifactId: 'data-chat',
        artifacts,
        studioTurns: [],
        showGoalSeekCard: false,
      },
      'Nếu giá giấy tăng 12% trong quý 2, khách cần trả tiền trong bao nhiêu ngày để đủ tiền chi 2,0 tháng?',
    );
    expect(gsTurn.artifacts['data-chat'].status).toBe('reviewing');
    expect(gsTurn.showGoalSeekCard).toBe(true);
    expect(gsTurn.studioTurns[gsTurn.studioTurns.length - 1].text).toContain('tối đa 43 ngày');

    // 2. Free-text answer on Sheet 1 while questioning mutates price_delta
    const sheet1Arts = { ...gsTurn.artifacts, 'sheet-1': { status: 'questioning' as const } };
    const priceTurn = aop.interpretStudioChatMessage(
      {
        company: phuan,
        scenarioId: 'base',
        activeArtifactId: 'sheet-1',
        artifacts: sheet1Arts,
        studioTurns: [],
        showGoalSeekCard: true,
      },
      'Tăng giá bán 3%',
    );
    expect(priceTurn.artifacts['sheet-1'].status).toBe('reviewing');
    expect(
      priceTurn.company.assumptions.find((a) => a.id === 'price_delta')?.value,
    ).toBeCloseTo(0.03, 5);

    // 3. Sheet 4 Q1 priority edits work during questioning, reviewing, and confirmed
    const sheet4Question = aop.interpretStudioChatMessage(
      {
        company: phuan,
        scenarioId: 'base',
        activeArtifactId: 'sheet-4',
        artifacts: { ...priceTurn.artifacts, 'sheet-4': { status: 'questioning' } },
        studioTurns: [],
        showGoalSeekCard: true,
      },
      'Chuẩn hóa báo giá khách kho lạnh',
    );
    expect(sheet4Question.artifacts['sheet-4'].status).toBe('reviewing');
    expect(
      sheet4Question.company.calendar.find((c) => c.id === 'c_q1_priority')?.label,
    ).toContain('Chuẩn hóa báo giá khách kho lạnh');

    const sheet4ReviewEdit = aop.interpretStudioChatMessage(
      {
        company: sheet4Question.company,
        scenarioId: 'base',
        activeArtifactId: 'sheet-4',
        artifacts: sheet4Question.artifacts,
        studioTurns: sheet4Question.studioTurns,
        showGoalSeekCard: true,
      },
      'Đổi ưu tiên quý 1 sang giảm giờ đổi khuôn máy in',
    );
    const updatedCal = sheet4ReviewEdit.company.calendar.find((c) => c.id === 'c_q1_priority');
    expect(updatedCal?.label).toContain('Giảm giờ đổi khuôn máy in');
    expect(updatedCal?.dept).toBe('Sản xuất');
  });
});

describe('intake v2: regressions from W3/W4 audits', () => {
  const buildFromFile = (batchId?: string) => {
    const prev = aop.buildPreset('phu-an');
    const state = aop.createInitialIntakeV2State(prev);
    const parsed = aop.parseDelimitedAopText(
      [
        'Tên mặt hàng,SL gốc,SL kế hoạch,Giá thực thu,Giá vốn,Nhóm,Kênh',
        'Áo thun,100,120,200000,120000,Áo,Cửa hàng',
        'Quần jean,50,60,400000,250000,Quần,Shopee',
      ].join('\n'),
    );
    expect(parsed.ok).toBe(true);
    const rows = parsed.ok ? parsed.rows : [];
    return aop.buildCompanyFromIntakeFacts(
      state.profile,
      state.facts,
      rows,
      () => aop.buildPreset('phu-an'),
      prev,
      batchId,
    );
  };

  it('remaps risks/opportunities/thresholds when preserved items are rebuilt from a file', () => {
    const next = buildFromFile('bat_test');
    expect(() => aop.evaluateCompany(next)).not.toThrow();
    const keys = new Set(next.items.map((it) => `item.${aop.itemKey(it.id)}.`));
    for (const r of next.riskOpps) {
      const m = /^(item\.[a-z0-9_]+\.)/.exec(r.effect.nodeId);
      if (m) {
        expect(keys.has(m[1])).toBe(true);
      }
    }
  });

  it('stamps the file batch id on rebuilt items so provenance names the file', () => {
    const next = buildFromFile('bat_test');
    expect(next.items.every((it) => it.batchId === 'bat_test')).toBe(true);
    const ev = aop.evaluateCompany(next);
    expect(ev.provenance['pl.revenue']?.batchId).toBe('bat_test');
  });

  it('reads Vietnamese thousand separators and decimal commas', () => {
    expect(aop.parseVietnameseNumber('1.500 người')).toBe(1500);
    expect(aop.parseVietnameseNumber('1.200.000')).toBe(1200000);
    expect(aop.parseVietnameseNumber('2,5 tỷ')).toBe(2.5);
    expect(aop.parseVietnameseNumber('29000000000')).toBe(29000000000);
    expect(aop.parseVietnameseNumber('0.5')).toBe(0.5);
  });

  it('does not treat long money amounts as phone numbers but still strips real phones', () => {
    const money = aop.stripPersonalInfo('Tiền mặt 29000000000 đồng');
    expect(money.cleaned).toContain('29000000000');
    expect(money.strippedCategories).not.toContain('số điện thoại');
    const phone = aop.stripPersonalInfo('Gọi 0909 123 456 hoặc +84 909 123 456 nhé');
    expect(phone.strippedCategories).toContain('số điện thoại');
    expect(phone.cleaned).not.toContain('123 456');
  });
});

describe('intake v2: logic fixes (wc/volume, opex share, base company, industry chips, keyword numbers, sheet 4)', () => {
  const baseInput = (company: aop.CompanyT, activeArtifactId: aop.ArtifactId, status: 'questioning' | 'reviewing') => ({
    company,
    scenarioId: 'base' as const,
    activeArtifactId,
    artifacts: { ...aop.makeDefaultArtifactsMap(), [activeArtifactId]: { status } },
    studioTurns: [],
    showGoalSeekCard: false,
  });
  const factsWith = (company: aop.CompanyT, patch: Partial<Record<aop.FactKey, number>>) => {
    const state = aop.createInitialIntakeV2State(company);
    const facts = { ...state.facts };
    for (const [k, v] of Object.entries(patch)) {
      facts[k as aop.FactKey] = { ...facts[k as aop.FactKey], value: v as number };
    }
    return { state, facts };
  };

  it('wires wc fact into opening receivable / inventory and volume fact into item volumes', () => {
    const phuan = aop.buildPreset('phu-an');
    const { state, facts } = factsWith(phuan, { revenue: 100, wc: 12, volume: 5 });
    const next = aop.buildCompanyFromIntakeFacts(
      { ...state.profile, wcLabel: 'Công nợ khách chưa thu', unitName: 'triệu thùng' },
      facts,
      null,
      () => aop.buildPreset('phu-an'),
      phuan,
    );
    expect(next.assumptions.find((a) => a.id === 'opening_receivable')?.value).toBe(12e9);
    expect(next.items.reduce((s, it) => s + it.base.volume, 0)) .toBeGreaterThan(4.9e6);
    expect(next.items.reduce((s, it) => s + it.base.volume, 0)).toBeLessThan(5.1e6);
    const ev = aop.evaluateCompany(next);
    expect(ev.get('wc.ar.opening')).toBe(12e9);

    const retail = aop.buildPreset('retail-chain');
    const r = factsWith(retail, { revenue: 10, wc: 3 });
    const nextRetail = aop.buildCompanyFromIntakeFacts(
      { ...r.state.profile, wcLabel: 'Giá trị hàng tồn kho hiện tại' },
      r.facts,
      null,
      () => aop.buildPreset('retail-chain'),
      retail,
    );
    expect(nextRetail.assumptions.find((a) => a.id === 'opening_inventory')?.value).toBe(3e9);
  });

  it('shares one opex budget constant and keeps the existing item catalog when no rows are given', () => {
    expect(aop.OPEX_BUDGET_SHARE).toBe(0.55);
    const base = aop.buildPreset('phu-an');
    const fixed = factsWith(base, { revenue: 100, fixedCost: 0.5 });
    const built = aop.buildCompanyFromIntakeFacts(fixed.state.profile, fixed.facts, null, () => aop.buildPreset('phu-an'), base);
    const opex = built.budget.filter((b) => !b.isCapex).reduce((s, b) => s + b.amount, 0);
    expect(opex / (0.5e9 * 12)).toBeCloseTo(aop.OPEX_BUDGET_SHARE, 3);
    const phuan = aop.buildPreset('phu-an');
    const custom = {
      ...phuan,
      items: phuan.items.slice(0, 2).map((it, i) => ({ ...it, name: `Hàng riêng ${i + 1}` })),
    };
    const { state, facts } = factsWith(custom, { revenue: 50 });
    const next = aop.buildCompanyFromIntakeFacts(state.profile, facts, null, () => aop.buildPreset('phu-an'), custom);
    expect(next.items.map((it) => it.name)).toEqual(['Hàng riêng 1', 'Hàng riêng 2']);
    const rev = next.items.reduce((s, it) => s + it.base.volume * it.base.netPrice, 0);
    expect(rev / 1e9).toBeCloseTo(50, 0);
  });

  it('builds chips from the live company, not hard-coded Phú An days', () => {
    const retail = aop.buildPreset('retail-chain');
    const leaksRetail = aop.getArtifactBuildPrompt('leaks', retail);
    const retailDays = retail.assumptions.find((a) => a.id === 'dso_days')!.value;
    expect(leaksRetail.chips.some((c) => c.code === `dso:${retailDays}`)).toBe(true);
    expect(leaksRetail.chips.some((c) => c.code === 'dso:37' || c.code === 'dso:54')).toBe(false);

    const phuan = aop.buildPreset('phu-an');
    const today = aop.getArtifactBuildPrompt('today', phuan);
    const limit = phuan.thresholds.find((t) => t.id === 't1')!.limit;
    expect(today.chips.find((c) => c.isEstimate)?.code).toBe(`thr_cash:${limit}`);

    const noDso = { ...retail, assumptions: retail.assumptions.filter((a) => a.id !== 'dso_days') };
    const waste = aop.getArtifactBuildPrompt('leaks', noDso);
    expect(waste.chips.some((c) => c.code.startsWith('price:'))).toBe(false);
    const cut = waste.chips.find((c) => c.code === 'waste:0.03');
    expect(cut).toBeDefined();
    const applied = aop.applyArtifactPromptCodeToState(baseInput(noDso, 'leaks', 'questioning'), 'leaks', 'waste:0.03', 'x');
    expect(applied.company.assumptions.find((a) => a.id === 'ops.returnRate')!.value).toBeCloseTo(0.015, 5);
    expect(applied.company.assumptions.find((a) => a.id === 'price_delta')!.value).toBe(0);
  });

  it('assigns free numbers by keyword and asks again when there is none', () => {
    const phuan = aop.buildPreset('phu-an');
    const dso = aop.interpretStudioChatMessage(baseInput(phuan, 'today', 'questioning'), 'kỳ thu 45 ngày');
    expect(dso.company.assumptions.find((a) => a.id === 'dso_days')!.value).toBe(45);
    expect(dso.company.thresholds.find((t) => t.id === 't1')!.limit).toBe(
      phuan.thresholds.find((t) => t.id === 't1')!.limit,
    );

    const bare = aop.interpretStudioChatMessage(baseInput(phuan, 'today', 'questioning'), '45');
    expect(bare.company).toBe(phuan);
    expect(bare.artifacts.today.status).toBe('questioning');
    expect(bare.studioTurns[bare.studioTurns.length - 1].text).toContain('nói rõ');

    const thr = aop.interpretStudioChatMessage(baseInput(phuan, 'leaks', 'questioning'), 'ngưỡng tiền 2,5 tháng');
    expect(thr.company.thresholds.find((t) => t.id === 't1')!.limit).toBe(2.5);
  });

  it('only rewrites the Q1 priority on Sheet 4 when the sentence says priority', () => {
    const phuan = aop.buildPreset('phu-an');
    const before = phuan.calendar.find((c) => c.id === 'c_q1_priority')?.label;
    const other = aop.interpretStudioChatMessage(
      baseInput(phuan, 'sheet-4', 'reviewing'),
      'Cho tôi xem kịch bản thận trọng',
    );
    expect(other.company.calendar.find((c) => c.id === 'c_q1_priority')?.label).toBe(before);
    expect(other.scenarioId).toBe('conservative');
    const prio = aop.interpretStudioChatMessage(
      baseInput(phuan, 'sheet-4', 'reviewing'),
      'Ưu tiên quý 1 là chốt khách kho lạnh',
    );
    expect(prio.company.calendar.find((c) => c.id === 'c_q1_priority')?.label).toContain('khách kho lạnh');
  });
});
