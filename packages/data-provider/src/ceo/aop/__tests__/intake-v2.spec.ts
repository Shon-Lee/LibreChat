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
