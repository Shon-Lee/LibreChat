import {
  FILE_WITHHELD,
  PROVIDER_TRUNCATION_MARKER,
  SAMPLE_PREVIEW_COMPANY_ID,
  ZERO_COMPANY_DRAFT_ID,
  buildPreset,
  createInitialIntakeV2State,
  createPiiMasker,
  extractNamesFromTexts,
  hasPiiPlaceholder,
  inferIntakeFromWebsiteHtml,
  interpretStudioChatMessage,
  isStatelessPreviewOrDraftId,
  isZeroCompanyDraftId,
  logScrub,
  maskValue,
  namesOfLeads,
  pseudonymizeResearchRequest,
  restoreCleanString,
  restoreValue,
  sanitizeAiAdviseRequest,
  sanitizeCompanyPii,
  sanitizeIntakeV2Session,
  stripPersonalInfo,
  truncateWithMarker,
} from '../index';

describe('CEO OS An Thái 9-class outbound PII pseudonymizer (pii.ts)', () => {
  it('pseudonymizes all 9 An Thái PII classes + binary/image data URIs with numbered tokens and restores them on server replies', () => {
    const masker = createPiiMasker({
      names: ['nguyễn thị thu hà'],
      taxCodes: ['8012345678'],
      companyNames: ['Phở Nguyễn Văn Bình'],
    });

    const prompt = [
      'Gặp Nguyễn Văn An hoặc CEO Trần Anh Tuấn, Võ Nguyên Giáp, cô Hương, em Hương, bạn Minh, thầy Tâm, Bác Ba.',
      'Tôi là Hoa. Liên hệ nguyễn thị thu hà qua (024) 7300 0101 hoặc 0909 123 456.',
      'Email: an.nguyen@gmail.com và Anh_An@Công-ty.com.vn.',
      'CCCD: 001203012345, cmnd 123456789, MST cá nhân 8012345678.',
      'Số TK: 0071000123456, tài khoản 0123456789 Vietcombank.',
      'Biển số 51H-123.45, VIN RLHJA3829MY012345, địa chỉ số 12 ngõ 45 Trần Thái Tông, Cầu Giấy.',
      'Tệp đính kèm avatar-ceo.jpg và data:application/pdf;base64,AAAA.',
    ].join(' ');

    const masked = masker.mask(prompt);

    for (const rawSecret of [
      'Nguyễn Văn An',
      'Trần Anh Tuấn',
      'Trần [',
      'Võ Nguyên Giáp',
      'cô Hương',
      'em Hương',
      'bạn Minh',
      'thầy Tâm',
      'Bác Ba',
      'là Hoa',
      'nguyễn thị thu hà',
      '(024) 7300 0101',
      '0909 123 456',
      'an.nguyen@gmail.com',
      'Anh_An@Công-ty.com.vn',
      '001203012345',
      '123456789',
      '8012345678',
      '0071000123456',
      '0123456789',
      '51H-123.45',
      'RLHJA3829MY012345',
      'số 12 ngõ 45 Trần Thái Tông',
      'avatar-ceo.jpg',
      'data:application/pdf;base64,AAAA',
    ]) {
      expect(masked).not.toContain(rawSecret);
    }

    expect(masked).toContain('CEO [KH_');
    expect(masked).toContain('[SDT_');
    expect(masked).toContain('[EMAIL_');
    expect(masked).toContain('[CCCD_');
    expect(masked).toContain('[MSTCN_');
    expect(masked).toContain('[STK_');
    expect(masked).toContain('[BSX_');
    expect(masked).toContain('[VIN_');
    expect(masked).toContain('[DIACHI_');
    expect(masked).toContain(FILE_WITHHELD);

    // Idempotent when masked twice
    expect(masker.mask(masked)).toBe(masked);

    // Same entity maps to same numbered placeholder, and server reply restores original names/phones
    const anToken = masker.mask('Nguyễn Văn An');
    expect(masker.mask('Nguyễn Văn An')).toBe(anToken);
    const fakeAiReply = `Đã ghi nhận đầu mối ${anToken} để đối chiếu công nợ.`;
    expect(masker.restore(fakeAiReply)).toBe(
      'Đã ghi nhận đầu mối Nguyễn Văn An để đối chiếu công nợ.',
    );

    // Streaming chunk restorer reassembles split [KH_n] tokens across chunk boundaries
    const stream = masker.streamRestorer();
    const out1 = stream.push(`Liên hệ ${anToken.slice(0, 3)}`);
    const out2 = stream.push(`${anToken.slice(3)} ngay hôm nay.`);
    const out3 = stream.end();
    expect(out1 + out2 + out3).toBe('Liên hệ Nguyễn Văn An ngay hôm nay.');

    // logScrub never logs raw PII values or mappings, only counts
    const infoSpy = jest.spyOn(console, 'info').mockImplementation(() => undefined);
    logScrub('test_boundary', masker);
    expect(infoSpy).toHaveBeenCalledTimes(1);
    const logDump = JSON.stringify(infoSpy.mock.calls);
    expect(logDump).not.toContain('Nguyễn Văn An');
    expect(logDump).not.toContain('0909');
    expect(logDump).toContain('pseudonymized');
    infoSpy.mockRestore();
  });

  it('M1: never eats Vietnamese money amounts, tax codes, or switchboards as phone numbers or CCCDs', () => {
    const masker = createPiiMasker();
    const moneyCases = [
      'doanh thu 84.000.000.000 đ',
      'tiền mặt 84000000000',
      'doanh thu 8400000000 đồng',
      'tài sản 84.123.456.789',
      'chi phí 0 123 456 789',
      'giá 0.912.345.678 đồng',
      'mã số thuế 0101234567',
      'doanh thu 84,5 tỷ',
      '84.500.000 đồng',
      'vốn 84 tỷ',
      'lương 8.500.000',
      '1.200.000.000',
      '0,5 tỷ',
      'VAT 10%',
      'hotline 1900 1234',
      'hotline: 1900 6750',
      '1900 6750',
    ];
    for (const input of moneyCases) {
      expect(masker.mask(input)).toBe(input);
    }

    // Real phones are still masked
    for (const phone of [
      '0912345678',
      '0912 345 678',
      '0912.345.678',
      '+84 912 345 678',
      '84912345678',
      '+84912345678',
      '091 234 5678',
      '024 7300 0101',
      '024-7300-0101',
      '(024) 7300 0101',
      'Zalo/Viber: 091 234 56 78',
      'https://zalo.me/0912345678',
    ]) {
      expect(createPiiMasker().mask(phone)).toContain('[SDT_1]');
    }
  });

  it('M2 & m7: preserves provinces, countries, products, brands and pronouns while catching lowercase/no-diacritic/ALL-CAPS 3-word names', () => {
    const preserved = [
      'Chi nhánh ở Bà Rịa - Vũng Tàu',
      'Xuất khẩu sang Anh Quốc',
      'Trà Anh Đào',
      'Tôi là Phú An',
      'Phở Nguyễn Văn Bình',
      'Công ty CP Phú An',
      'Thế Giới Di Động',
      'Tập đoàn Hòa Phát',
      'Mai Linh Taxi',
      'Cầu Giấy, Hà Nội',
      'Đường Nguyễn Văn Linh',
      'TP Hồ Chí Minh',
      'Công ty TNHH Nguyễn Văn Thành',
      'Cửa hàng Nguyễn Văn Bình tại Cầu Giấy',
      'Anh/chị đã nói là doanh thu 5 tỷ',
      'anh em trong công ty',
      'chị em nhà Lan',
      'https://phuan.vn/logo.svg',
    ];
    for (const text of preserved) {
      expect(createPiiMasker().mask(text)).toBe(text);
    }

    const caughtNames = [
      'Nguyễn Văn An gọi cho tôi hôm qua',
      'nguyễn văn an gọi cho tôi',
      'Nguyen Van An goi cho toi',
      'NGUYỄN VĂN AN',
      'chị Lan phụ trách kế toán',
      'Tiệm bánh chị Lan 0912345678',
      'anh Tuấn là giám đốc',
      'cô Hương bên nhân sự',
      'em Hương gửi bảng lương',
      'bạn Minh kho vận',
      'thầy Tâm dạy IELTS',
      'Bác Ba bảo vệ',
      'tôi là Hoa',
      'Tên tôi là Hoa',
      'Tôi là Lê Thị Hoa, giám đốc công ty',
      'CEO Trần Anh Tuấn',
      'Võ Nguyên Giáp',
      'Phạm Nhật Vượng',
    ];
    for (const text of caughtNames) {
      expect(createPiiMasker().mask(text)).toContain('[KH_1]');
    }
  });

  it('Decision 1: keeps user own records intact in sanitizeCompanyPii, sanitizeIntakeV2Session, and interpretStudioChatMessage while masking outbound structs via maskValue/pseudonymizeResearchRequest', () => {
    const preset = buildPreset('phu-an');
    const session = createInitialIntakeV2State(preset);
    const ownCompany = { ...preset, name: 'Phở Nguyễn Văn Bình' };
    expect(sanitizeCompanyPii(ownCompany).name).toBe('Phở Nguyễn Văn Bình');

    const ownSession = {
      ...session,
      studioTurns: [
        {
          role: 'user' as const,
          artifactId: 'today' as const,
          text: 'Doanh thu 84.000.000.000 đ tại Bà Rịa - Vũng Tàu, người ký Nguyễn Văn Bình 0909123456',
        },
      ],
    };
    expect(sanitizeIntakeV2Session(ownSession).studioTurns[0]?.text).toBe(
      ownSession.studioTurns[0].text,
    );

    const mutated = interpretStudioChatMessage(
      {
        company: preset,
        scenarioId: 'base',
        activeArtifactId: 'today',
        artifacts: session.artifacts,
        studioTurns: [],
        showGoalSeekCard: true,
      },
      'Đổi giả định thu tiền 45 ngày, doanh thu 84.000.000.000 đ, gửi Nguyễn Văn Bình 0911222333',
    );
    const userTurns = mutated.studioTurns.filter((t) => t.role === 'user');
    expect(userTurns[0]?.text).toContain('84.000.000.000 đ');
    expect(userTurns[0]?.text).toContain('Nguyễn Văn Bình');

    // Outbound boundary helpers mask deeply and restore cleanly
    const { request: cleanResearch, masker: researchMasker } = pseudonymizeResearchRequest({
      text: 'Xưởng của anh Tuấn 0912345678 ở Bà Rịa - Vũng Tàu, doanh thu 84.000.000.000 đ',
      ownerAnswers: [{ directionKind: 'region', answer: '20% là của chị Lan 0988777666' }],
    });
    expect(cleanResearch.text).not.toContain('anh Tuấn');
    expect(cleanResearch.text).not.toContain('0912345678');
    expect(cleanResearch.text).toContain('Bà Rịa - Vũng Tàu');
    expect(cleanResearch.text).toContain('84.000.000.000 đ');
    expect(cleanResearch.ownerAnswers[0]?.answer).not.toContain('chị Lan');
    expect(cleanResearch.ownerAnswers[0]?.answer).not.toContain('0988777666');
    expect(researchMasker.counts().KH).toBeGreaterThanOrEqual(2);

    const outboundAdvise = sanitizeAiAdviseRequest({
      question: 'Vì sao lãi ròng thấp? Tôi là Vũ Đức Minh, 0903111222',
      context: {
        numbers: [{ label: 'Doanh thu', text: '84.000.000.000 đ' }],
        trace: ['Ghi chú từ anh Khoa'],
        sources: ['tệp scan.jpeg'],
      },
    });
    expect(outboundAdvise.question).not.toContain('Vũ Đức Minh');
    expect(outboundAdvise.question).not.toContain('0903111222');
    expect(outboundAdvise.context.numbers[0]?.text).toBe('84.000.000.000 đ');
    expect(outboundAdvise.context.trace[0]).not.toContain('anh Khoa');
    expect(outboundAdvise.context.sources[0]).toContain(FILE_WITHHELD);

    const m = createPiiMasker();
    const maskedObj = maskValue(m, { leader: 'Nguyễn Văn An', note: 'SĐT 0912345678' });
    expect(maskedObj).toEqual({ leader: '[KH_1]', note: 'SĐT [SDT_1]' });
    expect(restoreValue(m, maskedObj)).toEqual({
      leader: 'Nguyễn Văn An',
      note: 'SĐT 0912345678',
    });

    expect(stripPersonalInfo('Gọi chị Lan 0909123456').strippedCategories).toEqual(
      expect.arrayContaining(['tên cá nhân', 'số điện thoại']),
    );
    expect(isZeroCompanyDraftId(ZERO_COMPANY_DRAFT_ID)).toBe(true);
    expect(isStatelessPreviewOrDraftId(ZERO_COMPANY_DRAFT_ID)).toBe(true);
    expect(isStatelessPreviewOrDraftId(SAMPLE_PREVIEW_COMPANY_ID)).toBe(true);
    expect(isStatelessPreviewOrDraftId('65f000000000000000000002')).toBe(false);
  });

  it('MJ-1, MJ-2, MJ-3 & MN-1: preserves raw website titles locally, separates full brand from bare directory name, catches lowercase/English-honorific names, and keeps dashless province variants', () => {
    // MJ-1: Offline HTML rules reader keeps all three reviewer website titles whole
    expect(
      inferIntakeFromWebsiteHtml(
        'https://binhshop.vn',
        '<html><head><title>Nguyễn Văn Bình Shop - Trang chủ</title></head><body></body></html>',
      ).profile.name,
    ).toBe('Nguyễn Văn Bình Shop');
    expect(
      inferIntakeFromWebsiteHtml(
        'https://gomsuhoa.vn',
        '<html><head><title>Gốm sứ Lê Thị Hoa</title></head><body></body></html>',
      ).profile.name,
    ).toBe('Gốm sứ Lê Thị Hoa');
    expect(
      inferIntakeFromWebsiteHtml(
        'https://anhtuan.vn',
        '<html><head><title>Cửa hàng anh Tuấn</title></head><body></body></html>',
      ).profile.name,
    ).toBe('Cửa hàng anh Tuấn');

    // MJ-2: Full brand with lead word stays whole, while bare directory name is masked
    const brandMasker = createPiiMasker({
      names: ['Nguyễn Văn Bình'],
      companyNames: ['Phở Nguyễn Văn Bình'],
    });
    expect(brandMasker.mask('Phở Nguyễn Văn Bình ký, Nguyễn Văn Bình là chủ')).toBe(
      'Phở Nguyễn Văn Bình ký, [KH_1] là chủ',
    );
    expect(brandMasker.restore('Phở Nguyễn Văn Bình ký, [KH_1] là chủ')).toBe(
      'Phở Nguyễn Văn Bình ký, Nguyễn Văn Bình là chủ',
    );

    // MN-1: companyNames keeps "Quán Bà Tư" whole for search while bare "Bà Tư" is masked
    const shopMasker = createPiiMasker({ companyNames: ['Quán Bà Tư'] });
    expect(shopMasker.mask('Tìm Quán Bà Tư ở Bà Rịa Vũng Tàu, chủ quán là Bà Tư')).toBe(
      'Tìm Quán Bà Tư ở Bà Rịa Vũng Tàu, chủ quán là Bà [KH_1]',
    );
    expect(createPiiMasker().mask('Chi nhánh ở Bà Rịa Vũng Tàu')).toBe(
      'Chi nhánh ở Bà Rịa Vũng Tàu',
    );
    expect(createPiiMasker().mask('Chi nhánh ở Bà Rịa, Vũng Tàu')).toBe(
      'Chi nhánh ở Bà Rịa, Vũng Tàu',
    );
    expect(createPiiMasker().mask('Cơ sở tại Thừa Thiên, Huế và Phan Rang Tháp Chàm')).toBe(
      'Cơ sở tại Thừa Thiên, Huế và Phan Rang Tháp Chàm',
    );

    // MJ-3: Lowercase honorific + name, lowercase no-diacritic 3-word names, and Mr./Ms. honorifics
    expect(createPiiMasker().mask('anh tuấn bên kế toán gọi cho tôi')).toBe(
      'anh [KH_1] bên kế toán gọi cho tôi',
    );
    expect(createPiiMasker().mask('chị lan phụ trách')).toBe('chị [KH_1] phụ trách');
    expect(createPiiMasker().mask('gọi cho anh tuan 0912 345 678')).toBe(
      'gọi cho anh [KH_1] [SDT_1]',
    );
    expect(createPiiMasker().mask('nguyen van an')).toBe('[KH_1]');
    expect(createPiiMasker().mask('hoang van minh')).toBe('[KH_1]');
    expect(createPiiMasker().mask('Mr. Tuan')).toBe('Mr. [KH_1]');
    expect(createPiiMasker().mask('Ms Lan')).toBe('Ms [KH_1]');

    // MJ-3 stopwords: common verbs/nouns after honorific syllables stay unchanged
    for (const phrase of [
      'anh đi công tác',
      'anh tính lại doanh thu',
      'bạn hàng lâu năm',
      'chú ý dòng tiền',
      'cô đọng báo cáo',
      'anh em trong xưởng',
      'chị em văn phòng',
      'trung tâm anh ngữ',
    ]) {
      expect(createPiiMasker().mask(phrase)).toBe(phrase);
    }

    // Fail-closed restore helper drops unissued/foreign tokens
    const m = createPiiMasker();
    const tok = m.mask('Nguyễn Văn An');
    expect(restoreCleanString(m, `Chủ là ${tok}`)).toBe('Chủ là Nguyễn Văn An');
    expect(restoreCleanString(m, 'Chủ là [KH_99]')).toBeNull();
    expect(hasPiiPlaceholder('Còn sót [SDT_2]')).toBe(true);
  });

  it('MN-3: masks >= 100k characters of worst-case inputs in under 1 second each', () => {
    const worstNames = 'Nguyễn Văn An '.repeat(7_600); // > 106k chars
    const worstZeros = '0'.repeat(105_000);
    const worstAddresses = 'địa chỉ '.repeat(13_500); // 108k chars

    expect(worstNames.length).toBeGreaterThan(100_000);
    expect(worstZeros.length).toBeGreaterThan(100_000);
    expect(worstAddresses.length).toBeGreaterThan(100_000);

    for (const sample of [worstNames, worstZeros, worstAddresses]) {
      const masker = createPiiMasker();
      const t0 = Date.now();
      const out = masker.mask(sample);
      const elapsedMs = Date.now() - t0;
      expect(typeof out).toBe('string');
      expect(elapsedMs).toBeLessThan(1_000);
    }
  });

  it('Round 4 B1: 0 seam leaks across every offset 3,900..4,100 for multi-word names, spaced phones, and addresses', () => {
    const fillerUnit = 'doanh thu bao bi tang truong deu ';
    const basePad = fillerUnit.repeat(130); // > 4,200 chars of clean prose with spaces
    const tail = ' ket qua kinh doanh quy bon on dinh.'.repeat(25);
    for (let offset = 3_900; offset <= 4_100; offset += 1) {
      const prefix = basePad.slice(0, offset);
      const sample = `${prefix} Liên hệ Nguyễn Văn An qua 0912 345 678 tại địa chỉ: 12 Lê Lợi, Quận 1.${tail}`;
      const m = createPiiMasker();
      const masked = m.mask(sample);
      expect(masked).not.toContain('Nguyễn Văn An');
      expect(masked).not.toContain('0912 345 678');
      expect(masked).not.toContain('12 Lê Lợi');
      expect(m.restore(masked)).toBe(sample);
    }
  });

  it('Round 4 M1, M2, M3, M4(2) & m4: sweeps repeated bare names, fixes directory & honorific over/under-masking, catches foreign/Western names, and marks provider truncation', () => {
    // M1: Bare repeat of an already-issued full name and last word (>= 3 letters) of a multi-word name
    const repeatMasker = createPiiMasker();
    expect(repeatMasker.mask('Cố vấn chị Lan, ông Trần Văn Sáu')).toBe(
      'Cố vấn chị [KH_2], ông [KH_1]',
    );
    const secondPass = repeatMasker.mask('Lan phụ trách bán hàng; Sáu ký');
    expect(secondPass).not.toContain('Lan');
    expect(secondPass).not.toContain('Sáu');
    expect(repeatMasker.restore(secondPass)).toBe('Lan phụ trách bán hàng; Sáu ký');

    // M1: extractNamesFromTexts returns discovered names as raw seeds without leaking tokens across maskers
    const seeds = extractNamesFromTexts([
      'Cố vấn chị Lan, ông Trần Văn Sáu, SĐT 0912345678',
      'Bà Hoa duyệt chi',
    ]);
    expect(seeds).toEqual(expect.arrayContaining(['Lan', 'Trần Văn Sáu', 'Hoa']));
    const seededChatMasker = createPiiMasker({ names: seeds });
    const chatMasked = seededChatMasker.mask('Hồ sơ ghi Lan phụ trách và Sáu ký duyệt');
    expect(chatMasked).not.toContain('Lan');
    expect(chatMasked).not.toContain('Sáu');
    expect(seededChatMasker.restore(chatMasked)).toBe('Hồ sơ ghi Lan phụ trách và Sáu ký duyệt');

    // M2: Directory names are never dropped by the honorific stopword list, and 1-word directory names only match capitalized forms
    const dirMasker = createPiiMasker({ names: ['Minh', 'Bảo', 'Hoa', 'Lan', 'Dũng', 'An', 'Thành', 'Tâm'] });
    expect(dirMasker.mask('Minh báo giá; Bảo chốt đơn')).toBe('[KH_1] báo giá; [KH_2] chốt đơn');
    expect(dirMasker.mask('hoa hồng, lan can, dũng cảm')).toBe('hoa hồng, lan can, dũng cảm');
    expect(dirMasker.mask('An toàn lao động; Thành lập xưởng; Tâm lý khách hàng')).toBe(
      'An toàn lao động; Thành lập xưởng; Tâm lý khách hàng',
    );

    // M3: Positive Vietnamese given-name list for lowercase & no-diacritic honorifics
    for (const [input, expectedPrefix] of [
      ['anh minh kiểm kho', 'anh [KH_1]'],
      ['chị minh kế toán', 'chị [KH_1]'],
      ['anh bảo giao hàng', 'anh [KH_1]'],
      ['ong tuan duyet', 'ong [KH_1]'],
      ['ba hoa thu quy', 'ba [KH_1]'],
      ['co lan nhan don', 'co [KH_1]'],
      ['chu hung xuong in', 'chu [KH_1]'],
      ['bac minh bao ve', 'bac [KH_1]'],
      ['thay long day toan', 'thay [KH_1]'],
    ] as const) {
      expect(createPiiMasker().mask(input)).toContain(expectedPrefix);
    }

    // M3: Business role/noun combinations and case-sensitive English honorific non-names stay untouched
    for (const untouched of [
      'chị giám đốc',
      'anh khách hàng',
      'anh hợp đồng',
      'anh nhân viên',
      'anh ngân hàng',
      'chị trưởng phòng',
      'MS Excel',
      'MS Office 365',
      'ms excel',
      'miss you',
      'dr pepper',
      'xuất khẩu sang Anh Quốc',
    ]) {
      expect(createPiiMasker().mask(untouched)).toBe(untouched);
    }

    // M3: "Anh Quốc" regression fixed when followed by a person's given name, plus cue verbs & role words
    for (const personSample of [
      'anh Quốc Tuấn phụ trách',
      'anh Quốc Hưng báo giá',
      'Anh Quốc Việt ký duyệt',
      'gọi cho Tuấn ngay',
      'nhờ Lan chốt giá',
      'bảo Hùng gửi file',
      'gặp Thảo chiều nay',
      'báo cho Dũng biết',
      'hỏi Thảo số tồn kho',
      'chuyển cho Minh duyệt',
      'tên Lan',
      'tên là Lan',
      'tên: Hùng',
      'kế toán Lan',
      'thủ kho Hùng',
      'giám đốc Tuấn',
      'trưởng phòng Hoa',
    ]) {
      const m = createPiiMasker();
      const out = m.mask(personSample);
      expect(out).toContain('[KH_1]');
      expect(m.restore(out)).toBe(personSample);
    }

    // M4(2): Foreign full names, English cue phrases, and Western-order Vietnamese names
    for (const foreignSample of [
      'John Smith sent the quote',
      'Sarah Johnson and Jennifer Lee joined',
      'Tom Hanks reviewed it',
      'my name is John Smith',
      'Call John Smith tomorrow',
      'Contact Sarah for pricing',
      'Regards, Sarah',
      'Thanks, Tom',
      'From: Jennifer Lee',
      'Tuan Nguyen approved the budget',
    ]) {
      const m = createPiiMasker();
      const out = m.mask(foreignSample);
      expect(out).toContain('[KH_1]');
      expect(m.restore(out)).toBe(foreignSample);
    }
    for (const nonForeign of [
      'nhà máy tại Bình Dương và Binh Duong',
      'chi nhánh Thái Nguyên và Mai Linh',
      'shipped from Vietnam on Monday',
    ]) {
      expect(createPiiMasker().mask(nonForeign)).toBe(nonForeign);
    }

    // m4: Provider truncation helper appends visible marker only when cut
    expect(truncateWithMarker('ngắn gọn', 100)).toBe('ngắn gọn');
    const cut = truncateWithMarker('a'.repeat(200), 120);
    expect(cut.length).toBeLessThanOrEqual(120);
    expect(cut.endsWith(PROVIDER_TRUNCATION_MARKER)).toBe(true);
  });

  it('Round 5 MJ-1, mn-1..mn-4 & mn-6: protects 37-word place/compound/brand neighbours during last-word sweep, fixes bác sĩ / Contact Information / English brand nouns / Hoàng Anh Gia Lai, and scales O(|text|) on 3,000-name directories', () => {
    // MJ-1 targeted pairs: places & compounds stay whole while bare person references still mask
    {
      const mNam = createPiiMasker();
      mNam.mask('Nguyễn Văn Nam gọi 0912345678');
      expect(mNam.mask('Việt Nam xuất khẩu')).toBe('Việt Nam xuất khẩu');
      expect(mNam.mask('Đông Nam Á')).toBe('Đông Nam Á');
      expect(mNam.mask('Hà Nam')).toBe('Hà Nam');
      expect(mNam.mask('Nam phụ trách kho')).toBe('[KH_2] phụ trách kho');
      expect(mNam.mask('Nguyễn Văn Nam ký')).toBe('[KH_1] ký');
    }
    {
      const mHai = createPiiMasker();
      mHai.mask('Nguyễn Văn Hải phụ trách');
      expect(mHai.mask('Hải quan và Hải sản')).toBe('Hải quan và Hải sản');
      expect(mHai.mask('Hải ký')).toBe('[KH_2] ký');
    }
    {
      const mHoa = createPiiMasker();
      mHoa.mask('Lê Thị Hoa duyệt');
      expect(mHoa.mask('Hoa Sen Group và Hoa hồng')).toBe('Hoa Sen Group và Hoa hồng');
      expect(mHoa.mask('Hoa gửi báo giá')).toBe('[KH_2] gửi báo giá');
    }
    {
      const mLoi = createPiiMasker();
      mLoi.mask('Trần Văn Lợi kiểm kho');
      expect(mLoi.mask('Lợi nhuận tăng')).toBe('Lợi nhuận tăng');
      expect(mLoi.mask('Lợi duyệt')).toBe('[KH_2] duyệt');
    }
    {
      const mBinh = createPiiMasker();
      mBinh.mask('Nguyễn Văn Bình báo cáo');
      expect(mBinh.mask('Bình quân mỗi tháng')).toBe('Bình quân mỗi tháng');
      expect(mBinh.mask('Bình chốt đơn')).toBe('[KH_2] chốt đơn');
    }

    // MJ-1: Reviewer's full 37-word sweep probe (0 changed place/compound outputs)
    const sweepPairs: Record<string, string[]> = {
      Nam: ['Việt Nam xuất khẩu', 'Nam Định', 'Hà Nam', 'Nam Á'],
      Hà: ['Hà Nội', 'Hà Tĩnh', 'Hà Nam'],
      Hải: ['Hải Phòng', 'Hải sản', 'Hải quan'],
      Dương: ['Bình Dương', 'Dương Quang'],
      Long: ['Long An', 'Hạ Long', 'Long Thành'],
      Thái: ['Thái Lan', 'Thái Nguyên', 'Thái Bình'],
      Đức: ['Đức xuất khẩu', 'Đức Giang'],
      Mỹ: ['Mỹ phẩm', 'Hoa Kỳ (Mỹ)', 'Mỹ Tho'],
      Hưng: ['Hưng Yên', 'Hưng Thịnh'],
      Lâm: ['Lâm Đồng', 'Lâm sản'],
      Việt: ['Việt Nam', 'Việt Đức'],
      Phong: ['Phong cách', 'Phong Điền'],
      Sơn: ['Sơn La', 'Sơn Hà'],
      Lợi: ['Lợi nhuận', 'Lợi ích', 'Lợi thế'],
      Hoa: ['Hoa hồng', 'Hoa Kỳ', 'Hoa Sen'],
      Lộc: ['Lộc Ninh'],
      Tín: ['Tín dụng', 'Tín hiệu'],
      Nghĩa: ['Nghĩa vụ'],
      Quang: ['Quang Trung'],
      Bình: ['Bình Dương', 'Bình Thuận', 'Bình quân'],
      Thắng: ['Thắng lợi'],
      Hạnh: ['Hạnh phúc'],
      Phúc: ['Phúc lợi'],
      Tâm: ['Tâm lý'],
      Thành: ['Thành phố', 'Thành Công'],
      Trung: ['Trung Quốc', 'Trung tâm', 'Trung bình'],
      Nhật: ['Nhật Bản'],
      Hòa: ['Hòa Bình', 'Hòa vốn', 'Hòa Phát'],
      Đông: ['Đông Nam Á', 'Đông Anh'],
      Tây: ['Tây Ninh', 'Tây Nguyên'],
      Bắc: ['Bắc Ninh', 'Bắc Giang'],
      Xuân: ['Xuân Thủy'],
      Thu: ['Thu nhập', 'Thu hồi'],
      Cường: ['Cường độ'],
      Thịnh: ['Thịnh vượng'],
      Phát: ['Phát triển', 'Phát hành'],
      Tài: ['Tài chính', 'Tài sản'],
    };
    expect(Object.keys(sweepPairs)).toHaveLength(37);
    const changed: string[] = [];
    for (const [lastWord, samples] of Object.entries(sweepPairs)) {
      const m = createPiiMasker({ names: [`Nguyễn Văn ${lastWord}`], companyNames: [] });
      for (const sample of samples) {
        const out = m.mask(`${sample}.`);
        if (out !== `${sample}.`) {
          changed.push(`${lastWord}: ${sample} => ${out}`);
        }
      }
    }
    expect(changed).toEqual([]);

    // mn-1: "bác sĩ", "bác tài", "chú trọng", "anh hùng dân tộc" stay untouched; "bác sĩ Hùng" masks Hùng
    for (const phrase of ['bác sĩ', 'bác tài', 'chú trọng', 'anh hùng dân tộc']) {
      expect(createPiiMasker().mask(phrase)).toBe(phrase);
    }
    const docMasker = createPiiMasker();
    expect(docMasker.mask('bác sĩ Hùng khám ca sáng')).toBe('bác sĩ [KH_1] khám ca sáng');
    expect(docMasker.restore('bác sĩ [KH_1] khám ca sáng')).toBe('bác sĩ Hùng khám ca sáng');

    // mn-2: English common nouns after cue words stay untouched; Contact Sarah still masks
    for (const cueNoun of [
      'Contact Information',
      'Contact Details',
      'Contact Us',
      'Contact Sales',
      'Contact Support',
      'Contact Team',
      'Contact Center',
      'Contact Person',
      'Contact Form',
      'Contact Page',
      'Contact Number',
      'Contact Email',
      'Contact Address',
    ]) {
      expect(createPiiMasker().mask(cueNoun)).toBe(cueNoun);
    }
    expect(createPiiMasker().mask('Contact Sarah')).toBe('Contact [KH_1]');

    // mn-3: English brand names followed by brand nouns stay searchable; John Smith still masks
    for (const brand of [
      'Mary Kay cosmetics',
      'Louis Vuitton bag',
      'Jack Daniels whisky',
      'Bill Gates Foundation',
      'Mark Anthony Brands',
      'Jordan Valley Co',
      'Martin Guitar',
    ]) {
      expect(createPiiMasker().mask(brand)).toBe(brand);
    }
    expect(createPiiMasker().mask('John Smith')).toBe('[KH_1]');

    // mn-4: Hoàng Anh Gia Lai stays whole
    expect(createPiiMasker().mask('Tập đoàn Hoàng Anh Gia Lai và Hoàng Anh Gia Lai')).toBe(
      'Tập đoàn Hoàng Anh Gia Lai và Hoàng Anh Gia Lai',
    );

    // mn-6: 3,000-name directory + 100k text masks well under 1 second via Word-Trie
    const roster3k = Array.from({ length: 3_000 }, (_, i) => `Nguyễn Văn Ab${i}`);
    const t0 = Date.now();
    const rosterMasker = createPiiMasker({ names: roster3k, companyNames: [] });
    const bigText = 'Doanh thu tăng theo Nguyễn Văn Ab5 và anh Hùng tại Việt Nam. '.repeat(1_800);
    const maskedBig = rosterMasker.mask(bigText);
    const elapsed3k = Date.now() - t0;
    expect(maskedBig).not.toContain('Nguyễn Văn Ab5');
    expect(maskedBig).toContain('Việt Nam');
    expect(elapsed3k).toBeLessThan(1_000);
  });

  it('Round 6 MJ-A, MJ-B, mn-A & mn-B: enforces exact-tone compound tails (0 fn2 regressions vs Round 4, 0 unambiguous pr2 changes), peels leading cue labels without vetoing Given+Surname, restricts cue-less brand exemptions, skips titles with/without dots, and masks cô giáo/thầy giáo/bác tài names', () => {
    // MJ-A: Targeted issued-name predicate cases vs place/noun compounds
    {
      const mHoa = createPiiMasker();
      mHoa.mask('Nguyễn Văn Hoa là nhân viên');
      expect(mHoa.mask('Hoa ký hợp đồng')).toBe('[KH_2] ký hợp đồng');
      expect(mHoa.mask('Hoa Kỳ và Hoa hồng')).toBe('Hoa Kỳ và Hoa hồng');
    }
    for (const [given, personSentences, untouchedCompounds] of [
      ['Phong', ['Phong phụ trách kho', 'Phong phú quý'], ['Phong cách', 'Phong Điền']],
      ['Loan', ['Loan báo giá cho khách', 'Loan báo cáo doanh thu', 'Loan tin tưởng đối tác'], []],
      ['Nhật', ['Nhật báo giá cho khách', 'Nhật báo cáo doanh thu', 'Nhật ký hợp đồng'], ['Nhật Bản']],
      ['Hòa', ['Hòa giải quyết khiếu nại', 'Hòa nhập hàng'], ['Hòa Bình', 'Hòa vốn', 'Hòa Phát']],
      ['Hạnh', ['Hạnh kiểm tra kho'], ['Hạnh phúc']],
      ['Trung', ['Trung lập kế hoạch'], ['Trung Quốc', 'Trung tâm', 'Trung bình']],
      ['Văn', ['Văn bán hàng', 'Văn minh chứng đơn'], ['Văn bản', 'Văn phòng']],
      ['Long', ['Long trong kho'], ['Long An', 'Hạ Long', 'Long Thành']],
    ] as const) {
      const m = createPiiMasker();
      m.mask(`Nguyễn Văn ${given} là nhân viên`);
      for (const s of personSentences) {
        const out = m.mask(s);
        expect(out.startsWith('[KH_')).toBe(true);
        expect(m.restore(out)).toBe(s);
      }
      for (const keep of untouchedCompounds) {
        expect(m.mask(keep)).toBe(keep);
      }
    }

    // MJ-A: Ambiguous compounds must mask when the given name was issued
    for (const [given, phrase] of [
      ['Phát', 'Phát đạt'],
      ['Kiên', 'Kiên quyết'],
      ['Đức', 'Đức tin'],
      ['Hòa', 'Hòa nhập'],
      ['Bình', 'Bình minh'],
      ['Phát', 'Phát sinh'],
      ['Nhật', 'Nhật ký'],
    ] as const) {
      const m = createPiiMasker();
      m.mask(`Nguyễn Văn ${given} là nhân viên`);
      expect(m.mask(phrase).startsWith('[KH_')).toBe(true);
    }

    // MJ-A: Full fn2 probe (58 names x 38 predicate phrases = 2,204 sentences) -> 0 regressions vs Round 4 baseline (80)
    const fn2Names = [
      'Hoa', 'Phong', 'Nhật', 'Loan', 'Mai', 'Thu', 'Long', 'Hải', 'Lợi', 'Bình',
      'Trung', 'Tín', 'Phát', 'Hòa', 'Nguyên', 'Nam', 'Quang', 'Quân', 'Văn', 'Xuân',
      'Đức', 'Đạt', 'Định', 'Hiếu', 'Huy', 'Khoa', 'Khánh', 'Kiên', 'Kim', 'Lan',
      'Linh', 'Ngọc', 'Như', 'Oanh', 'Phương', 'Quyết', 'Sơn', 'Thảo', 'Tâm', 'An',
      'Minh', 'Nghĩa', 'Thắng', 'Hạnh', 'Phúc', 'Cường', 'Thịnh', 'Mỹ', 'Lâm', 'Vinh',
      'Yến', 'Đông', 'Tiến', 'Hằng', 'Thành', 'Công', 'Bảo', 'Tài',
    ];
    const fn2Verbs = [
      'ký hợp đồng', 'báo giá cho khách', 'báo cáo doanh thu', 'phụ trách kho', 'duyệt đơn',
      'gọi khách', 'chốt đơn', 'gửi hàng', 'nhận hàng', 'xử lý đơn',
      'kiểm tra kho', 'trả lời khách', 'nhập hàng', 'mua hàng', 'bán hàng',
      'chi tiền', 'hẹn khách', 'họp với đối tác', 'nghỉ phép', 'trong kho',
      'sẽ đến', 'đã duyệt', 'đang xử lý', 'tổng hợp số liệu', 'giải quyết khiếu nại',
      'đạt chỉ tiêu', 'phát hiện lỗi', 'phát lương', 'hoàn tất đơn', 'sinh nhật hôm nay',
      'quyết định nghỉ', 'định giá lại', 'lập kế hoạch', 'tiến hành kiểm kê', 'minh chứng đơn',
      'tin tưởng đối tác', 'thanh toán tiền', 'phú quý',
    ];
    const round4BaselineUnmasked = new Set<string>([
      ...fn2Verbs.map((v) => `An ${v}`),
      ...fn2Verbs.map((v) => `Mỹ ${v}`),
      'Thu nhập hàng',
      'Thu mua hàng',
      'Thu chi tiền',
      'Thành lập kế hoạch',
    ]);
    expect(round4BaselineUnmasked.size).toBe(80);
    const fn2Regressions: string[] = [];
    let fn2Total = 0;
    for (const n of fn2Names) {
      const m = createPiiMasker({});
      m.mask(`Nguyễn Văn ${n} là nhân viên`);
      for (const v of fn2Verbs) {
        const sentence = `${n} ${v}`;
        fn2Total += 1;
        const out = m.mask(sentence);
        if (!out.startsWith('[KH_') && !round4BaselineUnmasked.has(sentence)) {
          fn2Regressions.push(`${sentence} => ${out}`);
        }
      }
    }
    expect(fn2Total).toBe(2_204);
    expect(fn2Regressions).toEqual([]);

    // MJ-B: Strippable leading title/label words after cues mask the person while keeping the role/label word
    expect(createPiiMasker().mask('Contact Person Sarah')).toBe('Contact Person [KH_1]');
    expect(createPiiMasker().mask('Call Manager David')).toBe('Call Manager [KH_1]');
    expect(createPiiMasker().mask('Contact Email Sarah')).toBe('Contact Email [KH_1]');
    expect(createPiiMasker().mask('Contact Team Lead Sarah')).toBe('Contact Team Lead [KH_1]');
    expect(createPiiMasker().mask('Contact Person: Sarah Jones')).toBe('Contact Person: [KH_1]');
    expect(createPiiMasker().mask('Call Customer Service David Lee')).toBe(
      'Call Customer Service [KH_1]',
    );
    expect(createPiiMasker().mask('Contact Support Engineer Tom')).toBe(
      'Contact Support Engineer [KH_1]',
    );

    // MJ-B: Stop words never veto Given + Surname whose first word is an English given name
    for (const [sample, expected] of [
      ['Contact Larry Page', 'Contact [KH_1]'],
      ['call Larry Page tomorrow', 'call [KH_1] tomorrow'],
      ['Contact Sarah Page', 'Contact [KH_1]'],
      ['my name is Emily Board', 'my name is [KH_1]'],
      ['Call Robert Service', 'Call [KH_1]'],
      ['Contact Jack Desk', 'Contact [KH_1]'],
      ['From: John Form', 'From: [KH_1]'],
      ['Regards, Sarah Center', 'Regards, [KH_1]'],
      ['Contact Mark Sales', 'Contact [KH_1]'],
      ['Contact David Info', 'Contact [KH_1]'],
    ] as const) {
      const m = createPiiMasker();
      const out = m.mask(sample);
      expect(out).toBe(expected);
      expect(m.restore(out)).toBe(sample);
    }

    // MJ-B: Bare UI/sign-off labels stay untouched
    for (const nonName of [
      'Thanks, Form',
      'Regards, Board',
      'Thanks, Management',
      'thanks Team',
      'Contact Information',
      'Contact Details',
      'Contact Sales',
      'Call Support',
      'Call Center',
    ]) {
      expect(createPiiMasker().mask(nonName)).toBe(nonName);
    }

    // MJ-B: Product nouns do not exempt person names, and person cues override corporate suffixes & famous brands
    for (const [sample, leakedName] of [
      ['call Sarah Jones food order', 'Sarah'],
      ['Alice Brown shoes size 40', 'Alice'],
      ['David Brown food', 'David'],
      ['Mark Davis wine importer', 'Mark'],
      ['John Smith beer', 'John'],
      ['my name is David Miller Co', 'David'],
      ['Contact Sarah Jones Team', 'Sarah'],
      ['Contact Sarah Support', 'Sarah'],
      ['Thanks Anna Tran Group', 'Anna'],
      ['Please call John Smith Group tomorrow', 'John'],
      ['Contact John Group', 'John'],
      ['Contact Mary Kay', 'Mary'],
      ['Call Tom Ford', 'Tom'],
    ] as const) {
      const m = createPiiMasker();
      const out = m.mask(sample);
      expect(out).toContain('[KH_1]');
      expect(out).not.toContain(leakedName);
      expect(m.restore(out)).toBe(sample);
    }

    // MJ-B: Cue-less corporate suffixes & explicit famous competitor brands stay searchable
    for (const searchable of [
      'Bill Gates Foundation',
      'Mark Anthony Brands',
      'John Smith Group',
      'Sarah Lee Co is a supplier',
      'invoice for Robert Chen Corp',
      'Our accountant Jennifer Lee Inc',
      'Emma Wilson Holdings',
      'Michael Brown Company',
      'Bill Gates LLC',
      'John Smith PLC',
      'Mary Kay cosmetics',
      'Louis Vuitton bag',
      'Jack Daniels whisky',
      'Johnnie Walker whisky',
      'Tom Ford shoes',
      'Calvin Klein',
      'Ralph Lauren',
      'Hugo Boss',
      'Estee Lauder',
      'Marc Jacobs',
      'Michael Kors',
      'Tommy Hilfiger',
      'Martin Guitar',
      'Ben & Jerry',
      'Ben & Jerry Ice Cream',
    ]) {
      expect(createPiiMasker().mask(searchable)).toBe(searchable);
    }

    // mn-A: Titles with or without a dot after a cue skip the title and mask the surname
    expect(createPiiMasker().mask('Call Mr. Smith')).toBe('Call Mr. [KH_1]');
    expect(createPiiMasker().mask('Call Mr Smith')).toBe('Call Mr [KH_1]');
    expect(createPiiMasker().mask('Call Mr. Smith Manager')).toBe('Call Mr. [KH_1] Manager');
    expect(createPiiMasker().mask('Hi, call Dr. Brown')).toBe('Hi, call Dr. [KH_1]');
    expect(createPiiMasker().mask('Hi, call Dr Brown')).toBe('Hi, call Dr [KH_1]');
    expect(createPiiMasker().mask('Dear Ms. Clark')).toBe('Dear Ms. [KH_1]');
    expect(createPiiMasker().mask('Call Prof. Taylor')).toBe('Call Prof. [KH_1]');

    // mn-B: Compound Vietnamese role words mask the following capitalized name
    expect(createPiiMasker().mask('cô giáo Lan dạy lớp 1')).toBe('cô giáo [KH_1] dạy lớp 1');
    expect(createPiiMasker().mask('thầy giáo Hưng phụ trách')).toBe('thầy giáo [KH_1] phụ trách');
    expect(createPiiMasker().mask('bác tài Hải giao hàng')).toBe('bác tài [KH_1] giao hàng');
    for (const roleOnly of ['cô giáo', 'thầy giáo', 'bác tài', 'bác tài xế']) {
      expect(createPiiMasker().mask(roleOnly)).toBe(roleOnly);
    }
  });

  it('Round 7 M-1: removes dũng:cảm and remaining adjective/verb-colliding tails so issued/directory Dũng and peers mask before predicates while honorific control and lowercase prose stay intact', () => {
    const dungSentences = [
      'Dũng cảm ơn anh',
      'Dũng cảm thấy mệt',
      'Dũng cảm nhận',
      'Dũng cảm kích',
      'Dũng cảm động',
      'Dũng cảm tử',
    ] as const;

    // 1. Issued Dũng via earlier full-name mention
    const issuedMasker = createPiiMasker();
    issuedMasker.mask('Nguyễn Văn Dũng là nhân viên');
    for (const s of dungSentences) {
      const out = issuedMasker.mask(s);
      expect(out.startsWith('[KH_')).toBe(true);
      expect(out).not.toContain('Dũng');
      expect(issuedMasker.restore(out)).toBe(s);
    }

    // 2. Directory Dũng + honorific control
    const dirMasker = createPiiMasker({ names: ['Dũng'] });
    for (const s of dungSentences) {
      const out = dirMasker.mask(s);
      expect(out.startsWith('[KH_')).toBe(true);
      expect(out).not.toContain('Dũng');
    }
    const honOut = createPiiMasker().mask('Anh Dũng cảm ơn');
    expect(honOut).toBe('Anh [KH_1] cảm ơn');

    // Lowercase adjective in normal prose stays untouched even when Dũng is in directory
    expect(
      createPiiMasker({ names: ['Hoa', 'Lan', 'Dũng'] }).mask('hoa hồng, lan can, dũng cảm'),
    ).toBe('hoa hồng, lan can, dũng cảm');

    // 3. Extra adjective/verb-colliding tails removed in Round 7 audit also mask cleanly
    for (const [given, sentence] of [
      ['Bình', 'Bình thường đi làm sớm'],
      ['Bình', 'Bình thường xuyên kiểm kho'],
      ['Vinh', 'Vinh dự họp với khách'],
      ['Vinh', 'Vinh dự kiến giao hàng thứ sáu'],
      ['Trang', 'Trang thiết kế mẫu hộp mới'],
      ['Bảo', 'Bảo đảm nhận dự án'],
      ['Bảo', 'Bảo lãnh lương tháng này'],
      ['Tài', 'Tài trợ giúp khách hàng'],
      ['Thu', 'Thu gom hàng trong kho'],
      ['Tín', 'Tín nhiệm vụ kiểm kho'],
      ['Nam', 'Nam bộ phận kho'],
    ] as const) {
      const m = createPiiMasker();
      m.mask(`Nguyễn Văn ${given} là nhân viên`);
      const out = m.mask(sentence);
      expect(out.startsWith('[KH_')).toBe(true);
      expect(m.restore(out)).toBe(sentence);
    }
    expect(createPiiMasker({ names: ['Nguyễn Văn Nam'] }).mask('Nam Bộ xuất khẩu')).toBe(
      'Nam Bộ xuất khẩu',
    );
  });

  it('Round 7 minor 1: no longer keeps quang:học, so an issued Quang masks, while the other kept business pairs stay clear', () => {
    const quang = createPiiMasker({ names: ['Nguyễn Văn Quang'] });
    const sentence = 'Quang học lái xe';
    const masked = quang.mask(sentence);
    expect(masked.startsWith('[KH_')).toBe(true);
    expect(quang.restore(masked)).toBe(sentence);
    expect(quang.mask('Quang Trung')).toBe('Quang Trung');

    for (const [given, phrase] of [
      ['Thu', 'Thu mua hàng đợt này'],
      ['Thu', 'Thu chi tiền mặt'],
      ['Thu', 'Thu nhập tháng này'],
      ['Thu', 'Thu hồi công nợ'],
      ['Thành', 'Thành lập báo cáo tuần'],
      ['Khoa', 'Khoa học tiếng Anh'],
    ] as const) {
      const m = createPiiMasker({ names: [`Nguyễn Văn ${given}`] });
      expect(m.mask(phrase)).toBe(phrase);
    }
  });
});

describe('lead names an owner typed', () => {
  it('knows the full name and the given name', () => {
    expect(namesOfLeads({ 1: 'Trần Văn Hùng' })).toEqual(['Trần Văn Hùng', 'Hùng']);
  });

  it('knows the given name behind "anh", "chị" and a role written around it', () => {
    expect(namesOfLeads({ 1: 'Chị Lan' })).toContain('Lan');
    expect(namesOfLeads({ 1: 'chị lan' })).toContain('lan');
    expect(namesOfLeads({ 1: 'Kế toán chị Lan' })).toContain('Lan');
    expect(namesOfLeads({ 1: 'anh Hùng kế toán' })).toContain('Hùng');
  });

  it('splits two leads written in one box', () => {
    const names = namesOfLeads({ 1: 'Lê Minh Hoàng và chị Mai', 2: 'Tuấn / Bình (ca tối)' });
    for (const name of ['Hoàng', 'Mai', 'Tuấn', 'Bình']) {
      expect(names).toContain(name);
    }
  });

  it('leaves business words alone when a role is written with capitals', () => {
    const masker = createPiiMasker({
      names: namesOfLeads({ 1: 'Trưởng Phòng Kinh Doanh', 2: 'Kế Toán' }),
    });
    const text = 'Phải tăng doanh thu, thanh toán đúng hạn.';
    expect(masker.mask(text)).toBe(text);
  });

  it('does not take a role word as a given name', () => {
    const names = namesOfLeads({ 1: 'Kế toán trưởng', 2: 'Quản đốc xưởng', 3: '' });
    expect(names).not.toContain('toán');
    expect(names).not.toContain('trưởng');
    expect(names).not.toContain('đốc');
    expect(names).not.toContain('xưởng');
    expect(namesOfLeads(undefined)).toEqual([]);
  });
});

describe('name matching keeps the accents', () => {
  const masked = (names: string[], text: string) => {
    const masker = createPiiMasker({ names });
    const out = masker.mask(text);
    return { out, back: masker.restore(out) };
  };

  it('does not take Lần for the name Lan', () => {
    const text = 'Lần này giao Lan chốt đại lý.';
    const { out, back } = masked(['Lan'], text);
    expect(out).toBe('Lần này giao [KH_1] chốt đại lý.');
    expect(back).toBe(text);
  });

  it('tells Hùng from Hung in both directions', () => {
    const text = 'Bảng giá do Hùng làm, còn Hung giữ kho.';
    expect(masked(['Hùng'], text).out).toBe('Bảng giá do [KH_1] làm, còn Hung giữ kho.');
    expect(masked(['Hung'], text).out).toBe('Bảng giá do Hùng làm, còn [KH_1] giữ kho.');
  });

  it('masks the unaccented form of a name typed without accents', () => {
    const text = 'Gửi Tran Van Hung bảng giá, Hung tự chốt.';
    const { out, back } = masked(['Tran Van Hung'], text);
    expect(out).toBe('Gửi [KH_1] bảng giá, [KH_2] tự chốt.');
    expect(back).toBe(text);
  });

  it('gives each spelling its own token so restore returns what was written', () => {
    const text = 'Gửi Tran Van Hung trước, rồi gửi Trần Văn Hùng.';
    const { out, back } = masked(['Tran Van Hung', 'Trần Văn Hùng'], text);
    expect(out).not.toContain('Hung');
    expect(out).not.toContain('Hùng');
    expect(back).toBe(text);
  });

  it('does not sweep "Sau" for a last name Sáu', () => {
    const { out } = masked(['Trần Văn Sáu'], 'Sau đó giao Sáu chốt.');
    expect(out).toBe('Sau đó giao [KH_1] chốt.');
  });

  it('still matches whatever the case, and either tone placement', () => {
    expect(masked(['Hùng'], 'Bảng của HÙNG đã xong.').out).toBe('Bảng của [KH_1] đã xong.');
    expect(masked(['Hoà'], 'Bảng của Hòa đã xong.').out).toBe('Bảng của [KH_1] đã xong.');
  });
});
