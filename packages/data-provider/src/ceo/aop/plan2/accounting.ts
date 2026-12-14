import type { Plan2 } from './types';

/** Công ty Mẫu B, an accounting service: the prototype's sample data, ported as it is. */
export const SAMPLE_B: Plan2 = {
  company: {
    name: 'Công ty Mẫu B',
    sub: 'Dịch vụ kế toán, thuế, tính lương · TP.HCM · 46 người',
    site: 'congtymau-ketoan.vn',
    research: {
      steps: [
        {
          name: 'Đọc website',
          note: 'xong · 9 trang',
          state: 'done',
        },
        {
          name: 'Tin tuyển dụng và mạng xã hội',
          note: 'xong · 4 tin trong 12 tháng',
          state: 'done',
        },
        {
          name: 'Khảo sát ngành dịch vụ kế toán',
          note: 'xong · 14 mục',
          state: 'done',
        },
        {
          name: 'Doanh nghiệp mới thành lập ở TP.HCM năm 2026',
          note: 'đang làm · 2/5 nguồn',
          state: 'run',
        },
        {
          name: 'Đoán cách kiếm tiền và ước số còn thiếu',
          note: 'chờ',
          state: 'todo',
        },
      ],
      reading: [
        'congtymau-ketoan.vn/bang-gia',
        'congtymau-ketoan.vn/doi-ngu',
        'congtymau-ketoan.vn/khach-hang',
        'Thống kê doanh nghiệp đăng ký mới, tháng 11/2026',
      ],
      found: [
        {
          text: '46 người, 36 kế toán viên',
          source: 'Web',
          page: 'trang Đội ngũ',
        },
        {
          text: 'Hơn 500 khách đang dùng gói',
          source: 'Web',
          page: 'trang Khách hàng',
        },
        {
          text: 'Gói tháng từ 2,5 đến 6 triệu',
          source: 'Web',
          page: 'Bảng giá',
        },
        {
          text: 'Có làm quyết toán, thành lập công ty',
          source: 'Web',
          page: 'trang Dịch vụ',
        },
        {
          text: 'Doanh nghiệp mới thành lập tăng khoảng 8%',
          source: 'Web',
          page: 'khảo sát ngành, minh họa',
        },
      ],
    },
    switchState: {
      stock: 'none',
      payment: ['prepaid', 'later'],
      limit: 'people',
      revenue: 'recurring',
      season: true,
      inputPrice: false,
    },
    switches: [
      {
        id: 'stock',
        name: 'Giữ hàng',
        question: 'Có phải bỏ tiền mua hàng hay nguyên liệu để sẵn trong kho không?',
        options: ['Không giữ', 'Giữ ít', 'Giữ nhiều'],
        pick: 0,
        why: 'Công ty bán giờ làm của kế toán viên, không bán hàng.',
        source: 'Web',
      },
      {
        id: 'payment',
        name: 'Khách trả',
        question: 'Khách thường trả tiền lúc nào?',
        parts: [
          {
            who: 'Gói kế toán tháng',
            options: ['Trả ngay', 'Trả sau', 'Trả trước', 'Theo đợt nghiệm thu'],
            pick: 2,
          },
          {
            who: 'Việc làm một lần',
            options: ['Trả ngay', 'Trả sau', 'Trả trước', 'Theo đợt nghiệm thu'],
            pick: 1,
          },
        ],
        why: 'Bảng giá ghi gói thu đầu mỗi quý. Quyết toán và thành lập công ty thu sau khi xong.',
        source: 'Web',
      },
      {
        id: 'limit',
        name: 'Giới hạn',
        question: 'Nếu mai khách đông gấp đôi, cái gì hết trước?',
        options: ['Máy và ca', 'Người', 'Chỗ', 'Đội làm', 'Xe và kho', 'Tiền'],
        pick: 1,
        why: 'Mỗi kế toán viên lo một số khách nhất định; đang tuyển thêm kế toán viên.',
        source: 'Web',
      },
      {
        id: 'revenue',
        name: 'Doanh thu',
        question: 'Tiền vào chủ yếu theo kiểu nào?',
        options: ['Nhiều đơn nhỏ lặp lại', 'Vài hợp đồng lớn', 'Trả đều theo tháng, khóa'],
        pick: 2,
        why: 'Phần lớn là gói tháng; việc một lần là phần nhỏ hơn.',
        source: 'Web',
      },
    ],
    auto: [
      {
        id: 'season',
        name: 'Mùa',
        value: 'Có. Tháng 1 đến 4 là mùa quyết toán thuế',
        source: 'Uoc',
        question: 'Tiền vào có dồn vào vài tháng không?',
      },
      {
        id: 'inputPrice',
        name: 'Giá đầu vào',
        value: 'Không lên xuống mạnh. Chi phí chính là lương',
        source: 'Uoc',
        question: 'Giá đầu vào có lên xuống mạnh không?',
      },
    ],
    numbers: [
      {
        id: 'staff',
        name: 'Số người',
        value: '46, trong đó 36 làm trực tiếp cho khách',
        note: 'trang Đội ngũ, 11/2026',
        source: 'Web',
      },
      {
        id: 'clients',
        name: 'Khách đang dùng gói',
        value: 'khoảng 520',
        note: 'trang Khách hàng ghi “hơn 500 doanh nghiệp”',
        source: 'Web',
      },
      {
        id: 'unitPrice',
        name: 'Giá gói bình quân',
        value: '3,5 triệu mỗi tháng',
        note: 'bảng giá 2,5 đến 6 triệu',
        source: 'Web',
      },
      {
        id: 'directCost',
        name: 'Bán 100 đồng tốn bao nhiêu tiền trực tiếp',
        value: '41 đồng, chủ yếu là lương người làm sổ',
        note: 'dịch vụ kế toán thường 38 đến 45 đồng',
        source: 'Uoc',
      },
      {
        id: 'fixedCost',
        name: 'Chi cố định mỗi tháng',
        value: '0,92 tỷ',
        note: '10 người văn phòng, thuê, phần mềm',
        source: 'Uoc',
      },
      {
        id: 'perPerson',
        name: 'Một người lo được',
        value: 'khoảng 15 khách, 6 giờ mỗi khách mỗi tháng',
        note: 'có trong bảng vì giới hạn là người',
        source: 'Uoc',
      },
      {
        id: 'churn',
        name: 'Khách bỏ gói mỗi năm',
        value: 'khoảng 12%',
        note: 'ngành thường 8 đến 15%',
        source: 'Uoc',
        flag: 'Nếu là 15%, khoảng hở tăng thêm 13%. Số này đổi được kế hoạch, anh/chị xem kỹ.',
      },
      {
        id: 'deferred',
        name: 'Tiền khách trả trước cho phần việc chưa làm',
        value: 'khoảng 2,7 tỷ',
        note: 'gói thu đầu quý, làm dần trong 3 tháng',
        source: 'Tinh',
      },
      {
        id: 'receivableDays',
        name: 'Việc một lần, khách trả sau',
        value: 'khoảng 38 ngày',
        note: 'có trong bảng vì việc một lần trả sau',
        source: 'Uoc',
      },
      {
        id: 'season',
        name: 'Mùa trong năm',
        value: 'Tháng 1 đến 4 cao',
        note: 'mùa quyết toán thuế',
        source: 'Uoc',
      },
    ],
    notApplicable: [
      {
        name: 'Hàng trong kho',
        reason: 'công ty không giữ hàng',
        switch: 'stock',
      },
      {
        name: 'Giá nguyên liệu',
        reason: 'chi phí chính là lương, công tắc giá đầu vào đang tắt',
        switch: 'inputPrice',
      },
      {
        name: 'Tăng ca máy',
        reason: 'giới hạn là người, không phải máy',
        switch: 'limit',
      },
    ],
    questions: [
      {
        id: 'revenue',
        short: 'việc làm một lần năm nay',
        question: 'Năm nay việc làm một lần mang về khoảng bao nhiêu?',
        why: 'Gói tháng em đã tính từ web: 520 khách × 3,5 triệu × 12 tháng = 21,8 tỷ. Việc một lần như quyết toán, thành lập công ty thì web không có.',
        example: '“Khoảng 6 tỷ.”',
        chips: ['Dưới 3 tỷ', '3 đến 8 tỷ', 'Trên 8 tỷ'],
        answer: '6,2 tỷ; gói tháng 21,8 là đúng',
        computes: 'Doanh thu 28,0 tỷ; doanh thu mỗi người làm trực tiếp 0,78 tỷ.',
        how: 'type',
      },
      {
        id: 'cash',
        short: 'tiền trong tài khoản',
        question: 'Hôm nay tài khoản công ty còn bao nhiêu tiền?',
        why: 'Chỉ anh/chị biết. Vì khách trả trước, em sẽ tách phần tiền của khách ra để tính tiền rảnh.',
        example: '“Khoảng 6 tỷ.”',
        chips: ['Dưới 3 tỷ', '3 đến 8 tỷ', 'Trên 8 tỷ'],
        answer: '6,0 tỷ',
        computes: 'Tiền rảnh 3,3 tỷ = 6,0 trừ 2,7 tiền khách trả trước.',
        how: 'type',
      },
      {
        id: 'debt',
        short: 'nợ vay',
        question: 'Công ty có vay không?',
        why: 'Tiền trả gốc không nằm trong lãi lỗ nhưng làm tiền mặt giảm.',
        example: '“Không vay.”',
        chips: ['Không vay', 'Có vay'],
        answer: 'Không vay',
        computes: 'Không có dòng lãi vay và trả gốc.',
        tapOnly: true,
        how: 'tap',
      },
      {
        id: 'target',
        short: 'đích 2027',
        question: 'Năm 2027 anh/chị muốn doanh thu bao nhiêu?',
        why: 'Đây là số của anh/chị, app không đoán. Em sẽ kiểm xem có thực tế không.',
        example: '“34 tỷ.”',
        chips: ['Theo nhịp cũ: 29,4 tỷ', 'Tăng 15%: 32,2 tỷ', 'Tăng 20%: 33,6 tỷ'],
        answer: '34 tỷ',
        computes: 'Khoảng hở so với nền, và các thẻ cần lấp bao nhiêu.',
        how: 'type',
      },
      {
        id: 'payout',
        short: 'khoản rút hoặc chia',
        question: 'Năm sau anh/chị định rút hoặc chia bao nhiêu, vào tháng nào?',
        why: 'Khoản này làm tiền rảnh giảm đúng tháng đó.',
        example: '“Chia 2 tỷ tháng 4, 3 tỷ tháng 12.”',
        chips: ['Không rút', 'Có rút'],
        answer: '2 tỷ tháng 4, 3 tỷ tháng 12',
        computes: 'Tiền rảnh thấp nhất có còn trên ngưỡng không.',
        how: 'type',
      },
    ],
    threshold: {
      value: '2,0 tỷ tiền rảnh',
      source: 'Chu',
      why: 'app đề xuất 1,4 tỷ (1,5 tháng chi cố định 0,92 tỷ); chủ chọn 2,0 tỷ tiền rảnh, so với tiền rảnh chứ không so với tiền trong tài khoản',
      how: 'tap',
    },
    plan: {
      kpis: [
        {
          label: 'Doanh thu 2027',
          value: '33,0 tỷ',
          sub: '+18% so với 28,0',
          source: 'Chon',
        },
        {
          label: 'Lãi trước thuế',
          value: '5,9 tỷ',
          sub: 'năm nay 5,6',
          source: 'Tinh',
        },
        {
          label: 'Tiền rảnh cuối năm',
          value: '2,9 tỷ',
          sub: 'đầu năm 3,3',
          source: 'Tinh',
        },
        {
          label: 'Tiền rảnh thấp nhất',
          value: '2,9 tỷ',
          sub: 'tháng 12 · ngưỡng 2,0',
          source: 'Tinh',
        },
      ],
      gap: {
        title: 'Anh/chị đặt đích 34 tỷ. Ba thẻ lấp được 3,6 trong 4,6 tỷ khoảng hở.',
        body: 'Còn 1,0 tỷ chưa có việc đứng sau. Em đề xuất lấy 33,0 làm đích chuẩn và để 34 vào kịch bản bứt phá. Hai cách khác:',
        alternatives: [
          'Thêm thẻ 4.',
          'Nâng thẻ 3 từ 100 lên 150 khách: thêm khoảng 0,9 tỷ, cần thêm 1 người bán và 3 người làm sổ.',
        ],
      },
      fromTo:
        'Từ 28,0 lên 33,0 tỷ: nền 29,4 (năm nay trừ khách bỏ, cộng khách mới theo nhịp cũ, tăng giá và thị trường), cộng 3,6 từ 3 thẻ.',
      cardCap: 'Tiền cho các thẻ 1,65 tỷ, trong trần anh/chị duyệt là 2,0 tỷ.',
      risks: [
        'Người giỏi nghỉ sau Tết, mỗi người đang lo khoảng 15 khách.',
        'Quá tải mùa quyết toán dẫn tới sai sót, khách bị phạt thuế.',
        'Phần mềm kế toán giá rẻ kéo mất khách nhỏ.',
      ],
      rhythm:
        'Câu hỏi tuần vào thứ Hai · họp ngày 10 hằng tháng · rà quý vào tháng 4, 7 và 10 · tháng 1 đến 4 xem giờ làm hằng tuần.',
      estimateCount: 7,
      basis: [
        {
          text: 'Doanh nghiệp mới thành lập ở TP.HCM tăng khoảng 8%. Đây là phần thị trường tự tăng của việc một lần.',
          source: 'Web',
        },
        {
          text: 'Theo nhịp cũ, năm 2027 công ty đạt 29,4 tỷ. Đích chuẩn 33,0 cao hơn 3,6 tỷ, cả 3,6 tỷ đến từ 3 thẻ. Đạt kiểm tra: có việc đứng sau.',
          source: 'Tinh',
        },
        {
          text: 'Đích 34 tỷ thì còn 1,0 tỷ chưa có việc đứng sau, nên để vào kịch bản bứt phá.',
          source: 'Tinh',
        },
        {
          text: 'Phần mềm kế toán giá rẻ đang kéo các khách rất nhỏ. Đây là rủi ro 3 ở phần 11.',
          source: 'Web',
        },
      ],
      basisOk: true,
      chanHead: ['Mảng', '2026', 'Q1', 'Q2', 'Q3', 'Q4', '2027'],
      chan: [
        ['Gói tháng', '21,8', '6,1', '6,4', '6,7', '7,1', '26,3'],
        ['Việc một lần', '6,2', '2,9', '1,4', '1,1', '1,3', '6,7'],
      ],
      chanTot: ['Tổng', '28,0', '9,0', '7,8', '7,8', '8,4', '33,0'],
      chanNote:
        'Gói tháng tăng dần theo số khách. Việc một lần dồn vào quý 1 vì mùa quyết toán thuế.',
      bridgeHead: [
        'Mảng',
        '2026',
        'Khách bỏ',
        'Khách mới nhịp cũ',
        'Tăng giá 5%',
        'Thị trường tự tăng',
        'Nền 2027',
        'Thẻ',
        '2027',
      ],
      bridge: [
        ['Gói tháng', '21,8', '−1,3', '+1,2', '+1,0', '', '22,7', '+3,6 (thẻ 1, 2, 3)', '26,3'],
        ['Việc một lần', '6,2', '', '', '', '+0,5', '6,7', '0', '6,7'],
      ],
      bridgeTot: ['Tổng', '28,0', '−1,3', '+1,2', '+1,0', '+0,5', '29,4', '+3,6', '33,0'],
      fall: {
        min: 26,
        max: 35,
        unit: 'tỷ',
        target: 34,
        steps: [
          {
            label: '2026',
            value: 28,
            total: true,
          },
          {
            label: 'Khách bỏ',
            value: -1.3,
          },
          {
            label: 'Khách mới',
            value: 1.2,
          },
          {
            label: 'Tăng giá',
            value: 1,
          },
          {
            label: 'Thị trường',
            value: 0.5,
          },
          {
            label: 'Nền 2027',
            value: 29.4,
            total: true,
          },
          {
            label: 'Thẻ 1',
            value: 0.5,
          },
          {
            label: 'Thẻ 2',
            value: 1.3,
          },
          {
            label: 'Thẻ 3',
            value: 1.8,
          },
          {
            label: 'Đích chuẩn',
            value: 33,
            total: true,
          },
        ],
      },
      bridgeSrc: [
        'Cột đổi theo công tắc “khách trả đều theo tháng”: tách khách bỏ, khách mới và tăng giá thay cho một cột thị trường chung.',
        'Khách bỏ [Ước]: 62 khách, rải đều nên mất bình quân nửa năm.',
        'Khách mới theo nhịp cũ [Chủ]: 55 khách, vào rải đều.',
        'Thị trường tự tăng [Web]: chỉ áp cho việc một lần.',
      ],
      keep: [
        {
          dept: 'Nhóm làm sổ',
          what: 'Tờ khai thuế nộp đúng hạn',
          now: '99,6%',
          source: 'Chu',
          target: '100%',
        },
        {
          dept: 'Nhóm làm sổ',
          what: 'Phần giờ làm cho khách',
          now: '74%',
          source: 'Tinh',
          target: '70 đến 85%',
        },
        {
          dept: 'Nhóm làm sổ',
          what: 'Khách nộp chứng từ trước ngày 5',
          now: '68%',
          source: 'Chu',
          target: '≥ 80%',
        },
        {
          dept: 'Kế toán nội bộ',
          what: 'Việc một lần, khách trả tiền sau bao nhiêu ngày',
          now: '38 ngày',
          source: 'Tinh',
          target: '≤ 30 ngày',
        },
      ],
      cards: [
        {
          n: 1,
          name: 'Giảm khách bỏ gói từ 12% xuống 7%',
          lead: 'Trưởng nhóm chăm sóc khách',
          money: '0,25 tỷ',
          goal: 'thêm 0,5 tỷ; 1,1 tỷ năm 2028',
          due: '31/12',
          status: {
            state: 'ok',
            label: 'Đủ 12 ô',
          },
          detail: {
            why: 'Khách bỏ làm mất 1,3 tỷ trong cầu khoảng hở [Ước]. Giữ thêm 26 khách là lấp 0,5 tỷ năm nay và 1,1 tỷ năm 2028.',
            weigh: [
              'Không làm: mỗi năm mất khoảng 62 khách.',
              'Cách A (chọn): 1 người chăm sóc khách, gọi trước khách có dấu hiệu bỏ, quà gia hạn.',
              'Cách B: giảm giá cho mọi khách gia hạn. Chưa chọn vì mất 1,0 tỷ doanh thu.',
            ],
            lead: 'Trưởng nhóm chăm sóc khách. Góp sức: nhóm làm sổ (báo khách nộp chứng từ chậm).',
            money: ['1 người chăm sóc khách: 0,18', 'Quà gia hạn: 0,07'],
            moneyTotal: '0,25 tỷ chi thường xuyên',
            measure: [
              'Số chính: khách bỏ trong quý, hiện khoảng 15 mỗi quý.',
              'Đích theo quý: tối đa 12 · 9 · 8 · 7 khách (cả năm 36, thay vì 62).',
              'Số giữ: giá gói bình quân không giảm.',
            ],
            milestones: [
              {
                date: '31/1',
                output: 'Danh sách 60 khách có dấu hiệu bỏ (nộp chứng từ chậm, hỏi giá nơi khác)',
                done: 'Đã gọi hết 60 khách',
              },
              {
                date: '31/3',
                output: 'Quý 1 tối đa 12 khách bỏ',
                done: 'Có lý do bỏ của từng khách',
              },
              {
                date: '30/6',
                output: 'Quý 2 tối đa 9 khách bỏ',
                done: 'Quà gia hạn đã gửi cho khách đủ 1 năm',
              },
            ],
            done: 'Cả năm tối đa 36 khách bỏ.',
            stop: 'Không dừng. Đến 30/6 mà quý 2 vẫn hơn 12 khách bỏ thì đổi cách.',
            dependency: 'Phần mềm báo khách nộp chứng từ chậm 2 tháng liền.',
            risk: 'Khách bỏ vì giá, không vì dịch vụ. Chặn: gói rút gọn cho khách rất nhỏ.',
            calc: 'Lãi góp khoảng 0,3 tỷ năm nay; hoàn vốn tháng 9.',
            weekly: [
              'Khách nào nộp chứng từ chậm 2 tháng liền?',
              'Tuần này có khách nào hỏi giá nơi khác?',
            ],
          },
        },
        {
          n: 2,
          name: 'Bán gói tính lương cho khách đang có',
          lead: 'Trưởng nhóm làm sổ',
          money: '0,40 tỷ',
          goal: 'thêm 1,3 tỷ',
          due: '31/12 · cổng 30/6',
          status: {
            state: 'ok',
            label: 'Đủ 12 ô',
          },
          detail: {
            why: 'Lấp 1,3 tỷ. Khách đang dùng gói kế toán phần lớn tự tính lương [Ước]; bán thêm cho khách cũ rẻ hơn tìm khách mới.',
            weigh: [
              'Không làm: khách tự tính lương hoặc mua nơi khác.',
              'Cách A (chọn): gói tính lương và bảo hiểm bán cho khách đang có.',
              'Cách B: bán phần mềm lương. Chưa chọn vì không phải việc công ty giỏi.',
            ],
            lead: 'Trưởng nhóm làm sổ. Góp sức: chăm sóc khách (giới thiệu gói).',
            money: ['Phần mềm lương: 0,15', '1 người chuyên lương: 0,25'],
            moneyTotal: '0,40 tỷ chi thường xuyên',
            measure: [
              'Số chính: khách dùng gói lương, hiện là 0.',
              'Đích theo quý: 20 · 60 · 90 · 120 khách, bình quân 1,8 triệu mỗi tháng.',
              'Số giữ: tờ khai thuế nộp đúng hạn 100%.',
            ],
            milestones: [
              {
                date: '28/2',
                output: 'Có gói, có giá, 10 khách dùng thử',
                done: '10 khách đã nhận bảng lương tháng đầu',
              },
              {
                date: '30/6',
                output: 'Cổng: 40 khách',
                done: 'Dưới 40 khách thì người chuyên lương quay về làm gói kế toán',
                gate: true,
              },
              {
                date: '30/9',
                output: '90 khách',
                done: 'Không khách nào bị sai lương 2 tháng liền',
              },
            ],
            done: '120 khách dùng gói lương, doanh thu thẻ cả năm 1,3 tỷ.',
            stop: 'Đến 30/6 dưới 40 khách thì người chuyên lương quay về làm gói kế toán.',
            dependency: 'Phần mềm lương nối được với phần mềm kế toán đang dùng.',
            risk: 'Sai lương làm mất cả khách kế toán. Chặn: 2 tháng đầu trưởng nhóm duyệt mọi bảng lương.',
            calc: 'Lãi góp khoảng 0,6 tỷ; hoàn vốn tháng 8.',
            weekly: [
              'Tuần này thêm bao nhiêu khách dùng gói lương?',
              'Bảng lương nào bị khách sửa?',
            ],
          },
        },
        {
          n: 3,
          name: 'Tìm khách qua ngân hàng và hội doanh nghiệp',
          lead: 'Giám đốc kinh doanh',
          money: '1,00 tỷ',
          goal: 'thêm 1,8 tỷ',
          due: '31/12 · cổng 30/6',
          status: {
            state: 'ok',
            label: 'Đủ 12 ô',
          },
          detail: {
            why: 'Lấp 1,8 trong 3,6 tỷ phần tăng nhờ thẻ. Doanh nghiệp mới thành lập tăng khoảng 8% [Web]; ngân hàng mở tài khoản cho doanh nghiệp mới và cần giới thiệu dịch vụ kế toán [Ước].',
            weigh: [
              'Không làm: khách mới chỉ đến theo nhịp cũ, 55 khách mỗi năm.',
              'Cách A (chọn): ký giới thiệu với chi nhánh ngân hàng và hội doanh nghiệp, hoa hồng 15% năm đầu.',
              'Cách B: quảng cáo tìm kiếm. Chưa chọn vì khách từ quảng cáo nhỏ và bỏ nhanh [Ước].',
            ],
            lead: 'Giám đốc kinh doanh. Góp sức: nhóm làm sổ (nhận khách mới), kế toán nội bộ (trả hoa hồng).',
            money: ['2 người bán: 0,50', 'Hoa hồng giới thiệu 15% năm đầu: 0,30', 'Hội thảo: 0,20'],
            moneyTotal: '1,00 tỷ chi thường xuyên',
            measure: [
              'Số chính: khách mới qua kênh này, hiện là 0.',
              'Đích theo quý: 10 · 40 · 70 · 100 khách.',
              'Số giữ: khách qua kênh này còn dùng sau 6 tháng từ 85% trở lên.',
            ],
            milestones: [
              {
                date: '31/1',
                output: 'Ký giới thiệu với 2 chi nhánh ngân hàng',
                done: 'Mỗi chi nhánh đã gửi ít nhất 3 khách',
              },
              {
                date: '31/3',
                output: '10 khách; 2 hội thảo',
                done: '10 khách đã trả quý đầu',
              },
              {
                date: '30/6',
                output: 'Cổng: 40 khách',
                done: 'Dưới 25 khách thì cắt hội thảo, chỉ giữ hoa hồng',
                gate: true,
              },
              {
                date: '30/9',
                output: '70 khách',
                done: 'Nhóm làm sổ đã nhận đủ người mới',
              },
            ],
            done: '100 khách mới qua kênh này đang dùng gói.',
            stop: 'Đến 30/6 dưới 25 khách thì cắt hội thảo, giữ lại 0,1 tỷ.',
            dependency: 'Nhóm làm sổ có người nhận khách mới: tuyển 6 người từ tháng 6 (phần 8).',
            risk: 'Khách được giới thiệu là công ty rất nhỏ, bỏ sau vài tháng. Chặn: hoa hồng trả theo quý khách còn dùng.',
            calc: 'Năm nay gần hòa vốn: thêm 1,8 doanh thu, tiền làm cho khách 0,7, tiền tìm khách 1,0. 100 khách ở lại năm 2028 mang về khoảng 4,2 tỷ. Hoàn vốn khoảng tháng 1/2028; app không ép thẻ phải có lãi trong năm vì khách trả đều theo tháng.',
            weekly: [
              'Tuần này ngân hàng gửi bao nhiêu khách?',
              'Khách nào đã ký mà chưa nộp chứng từ?',
            ],
          },
        },
      ],
      dept: {
        name: 'Nhóm làm sổ',
        goal: 'Giữ 520 khách gói và nhận thêm khách mới: khoảng 640 khách vào cuối năm.',
        lead: 'Thẻ 2',
        help: 'Thẻ 1 (báo khách chậm chứng từ), thẻ 3 (nhận khách mới)',
        keep: [
          'Tờ khai thuế nộp đúng hạn 100%.',
          'Phần giờ làm cho khách 70 đến 85%.',
          'Khách nộp chứng từ trước ngày 5 từ 80% trở lên.',
        ],
        people: '36 người, lên 43 (6 người rải từ tháng 6 đến 11, 1 người chuyên lương).',
        cost: 'Tiền trực tiếp 13,8 tỷ [Tính], gồm 0,6 tỷ cho người mới.',
        week: [
          'Tuần này ai làm quá 50 giờ?',
          'Khách nào chưa có người lo?',
          'Khách nào nộp chứng từ trễ 2 tháng liền?',
        ],
      },
      capTitle: 'Giờ cần trên giờ có, theo tháng',
      capUnit: '%',
      cap: {
        kind: 'm',
        unit: '%',
        band: [70, 85],
        limit: 110,
        limitLabel: 'Tháng cao điểm ≤ 110%',
        rows: [
          {
            label: 'T1',
            value: 90,
          },
          {
            label: 'T2',
            value: 104,
          },
          {
            label: 'T3',
            value: 106,
          },
          {
            label: 'T4',
            value: 94,
          },
          {
            label: 'T5',
            value: 72,
          },
          {
            label: 'T6',
            value: 73,
          },
          {
            label: 'T7',
            value: 74,
          },
          {
            label: 'T8',
            value: 76,
          },
          {
            label: 'T9',
            value: 78,
          },
          {
            label: 'T10',
            value: 80,
          },
          {
            label: 'T11',
            value: 82,
          },
          {
            label: 'T12',
            value: 84,
          },
        ],
        max: 130,
      },
      capNote:
        'Giờ có: 36 người × 1.650 giờ = 59.400 giờ một năm. Bình quân năm 2027 cần 84%, sát mức trên. Nếu giữ 36 người, tháng cao điểm quý 1/2028 lên khoảng 128%. Tuyển 6 người từ tháng 6 đến 11 thì còn khoảng 110%.',
      people: [
        {
          dept: 'Nhóm làm sổ',
          now: '36',
          next: '43',
          reason: '6 người làm sổ (phần 8), 1 người chuyên lương (thẻ 2)',
        },
        {
          dept: 'Bán hàng, chăm sóc khách',
          now: '4',
          next: '7',
          reason: '1 chăm sóc khách (thẻ 1), 2 người bán (thẻ 3)',
        },
        {
          dept: 'Quản lý, hành chính',
          now: '6',
          next: '6',
          reason: '',
        },
      ],
      peopleTot: {
        dept: 'Cả công ty',
        now: '46',
        next: '56',
        reason: '',
      },
      budget: [
        {
          item: 'Chi phí nền: văn phòng, thuê, phần mềm (2026 là 11,0; lương tăng 6%)',
          recurring: '11,66',
          capex: '',
        },
        {
          item: 'Thẻ 1',
          recurring: '0,25',
          capex: '',
        },
        {
          item: 'Thẻ 2',
          recurring: '0,40',
          capex: '',
        },
        {
          item: 'Thẻ 3',
          recurring: '1,00',
          capex: '',
        },
        {
          item: 'Máy tính cho 6 người mới',
          recurring: '',
          capex: '0,30',
        },
      ],
      budgetTot: {
        item: 'Tổng',
        recurring: '13,31',
        capex: '0,30',
      },
      pl: [
        {
          name: 'Doanh thu',
          now: '28,0',
          next: '33,0',
        },
        {
          name: 'Lãi gộp',
          now: '16,6 (59%)',
          next: '19,2 (58%)',
        },
        {
          name: 'Chi phí vận hành',
          now: '11,0',
          next: '13,3',
        },
        {
          name: 'Lãi vay',
          now: '0',
          next: '0',
        },
      ],
      plTot: {
        name: 'Lãi trước thuế',
        now: '5,6',
        next: '5,9',
      },
      cashTitle: 'Tiền trong tài khoản và tiền rảnh (tỷ)',
      cash: {
        free: [3.3, 3.9, 4.5, 5, 3.6, 3.9, 4.1, 4.4, 4.6, 4.7, 5.1, 5.5, 2.9],
        acct: [6, 7.9, 7.2, 6.4, 7.7, 6.7, 5.5, 8.6, 7.4, 6.1, 9.4, 8.4, 4.4],
        threshold: 2,
        max: 10,
        thLabel: 'Ngưỡng 2,0 (tiền rảnh)',
      },
      cashBridge: [
        'Tiền rảnh đầu năm 3,3',
        'Lãi trước thuế +5,9',
        'Thuế −1,2',
        'Khấu hao +0,2',
        'Máy tính cho người mới −0,3',
        'Chủ chia tháng 4 −2,0',
        'Chủ chia tháng 12 −3,0',
        'Tiền rảnh cuối năm 2,9',
      ],
      thresholds: [
        {
          name: 'Tiền rảnh thấp nhất',
          limit: '≥ 2,0 tỷ tiền rảnh (chủ chọn; app đề xuất 1,4)',
          current: '2,9',
          state: 'ok',
          why: 'Bắt buộc',
        },
        {
          name: 'Khách bỏ gói',
          limit: '≤ 10% một năm',
          current: '7%',
          state: 'ok',
          why: 'Trả đều theo tháng',
        },
        {
          name: 'Phần giờ làm cho khách',
          limit: 'Bình quân 70 đến 85%; cao điểm ≤ 110%',
          current: '84% · 106%',
          state: 'ok',
          why: 'Giới hạn là người',
        },
        {
          name: 'Việc một lần, khách trả tiền',
          limit: '≤ 45 ngày',
          current: '38',
          state: 'ok',
          why: 'Khách trả sau',
        },
        {
          name: 'Doanh thu mỗi người làm trực tiếp',
          limit: '≥ 0,75 tỷ một năm',
          current: '0,78',
          state: 'ok',
          why: 'Giới hạn là người',
        },
      ],
      scen: [
        {
          name: 'Doanh thu',
          conservative: '31,0',
          base: '33,0',
          stretch: '34,0',
        },
        {
          name: 'Lãi trước thuế',
          conservative: '4,4',
          base: '5,9',
          stretch: '6,5',
        },
        {
          name: 'Tiền rảnh thấp nhất',
          conservative: '1,7',
          base: '2,9',
          stretch: '3,4',
        },
      ],
      scenBad: 0,
      scenHow: [
        'Thận trọng: khách bỏ 15%, các thẻ chỉ đạt 60%.',
        'Bứt phá: các thẻ đạt 120%, việc một lần tăng 12%.',
      ],
      plays: [
        'Giảm khoản chia tháng 12 từ 3,0 xuống 1,8 tỷ. Tiền rảnh thấp nhất lên 2,9.',
        'Thẻ 3 dưới 25 khách vào 30/6 thì cắt hội thảo, giữ lại 0,1 tỷ.',
      ],
      riskTable: [
        {
          risk: 'Người giỏi nghỉ sau Tết',
          loss: 'Mỗi người lo khoảng 15 khách, khoảng 0,6 tỷ doanh thu',
          block: 'Thưởng giữ người trả vào tháng 4',
          watch: 'Trưởng nhóm làm sổ; ai xin nghỉ phép dài trước Tết',
        },
        {
          risk: 'Quá tải mùa quyết toán',
          loss: 'Khách bị phạt thuế, mất khách',
          block: 'Tuyển 6 người trước quý 1/2028; cộng tác viên mùa vụ',
          watch: 'Giờ làm cho khách trên 105% hai tuần liền',
        },
        {
          risk: 'Phần mềm kế toán giá rẻ',
          loss: 'Mất khách rất nhỏ',
          block: 'Gói rút gọn (thẻ 1)',
          watch: 'Khách hỏi giá nơi khác',
        },
      ],
      riskNote: 'Giá nguyên liệu không có trong 3 rủi ro này, vì công tắc giá đầu vào đang tắt.',
      cal: [
        {
          month: '1',
          text: 'Thẻ 1: danh sách 60 khách có dấu hiệu bỏ · Thẻ 3: ký 2 chi nhánh ngân hàng · Mùa quyết toán bắt đầu, xem giờ làm hằng tuần',
        },
        {
          month: '2',
          text: 'Thẻ 2: có gói, có giá, 10 khách dùng thử',
        },
        {
          month: '3',
          text: 'Thẻ 3: 10 khách, 2 hội thảo · Cao điểm giờ làm (106%)',
        },
        {
          month: '4',
          text: 'Rà quý 1 · Chủ chia 2 tỷ',
          big: true,
        },
        {
          month: '5',
          text: 'Không có mốc. Họp tháng ngày 10',
        },
        {
          month: '6',
          text: 'Thẻ 2: cổng 40 khách · Thẻ 3: cổng 25 khách · Bắt đầu tuyển 6 người làm sổ',
          big: true,
        },
        {
          month: '7',
          text: 'Rà quý 2 và chốt lại đích nửa cuối năm',
          big: true,
        },
        {
          month: '8',
          text: 'Không có mốc. Họp tháng ngày 10',
        },
        {
          month: '9',
          text: 'Thẻ 2: 90 khách · Thẻ 3: 70 khách',
        },
        {
          month: '10',
          text: 'Rà quý 3',
          big: true,
        },
        {
          month: '11',
          text: 'Người mới thứ 6 vào làm, kèm cặp trước mùa quyết toán',
        },
        {
          month: '12',
          text: 'Thẻ 3: 100 khách · Khoảng 640 khách gói · Chủ chia 3 tỷ · Lập kế hoạch 2028',
        },
      ],
      meet: {
        month: 'tháng 4',
        rows: [
          {
            label: 'Doanh thu tháng 4',
            plan: '2,9',
            actual: '2,8',
            state: 'wait',
            stateLabel: 'Vàng · 97%',
          },
          {
            label: 'Khách bỏ trong quý 1 (tối đa 12)',
            plan: '12',
            actual: '14',
            state: 'bad',
            stateLabel: 'Đỏ · hơn 2 khách',
          },
          {
            label: 'Giờ làm cho khách tháng 3',
            plan: '106%',
            actual: '112%',
            state: 'wait',
            stateLabel: 'Vàng · vượt kế hoạch',
          },
          {
            label: 'Tiền rảnh cuối tháng',
            plan: '3,6',
            actual: '3,7',
            state: 'ok',
            stateLabel: 'Xanh',
          },
          {
            label: 'Thẻ 2: 20 khách gói lương vào 31/3',
            plan: '20',
            actual: '17',
            state: 'wait',
            stateLabel: 'Vàng',
          },
          {
            label: 'Thẻ 3: 10 khách qua ngân hàng vào 31/3',
            plan: '10',
            actual: '11',
            state: 'ok',
            stateLabel: 'Xanh',
          },
        ],
        asks: [
          'Khách bỏ quý 1 vượt 2 khách: thêm gói rút gọn cho khách rất nhỏ ngay từ tháng 5?',
          'Tháng 3 giờ làm lên 112%: năm sau thuê cộng tác viên mùa vụ, hay tuyển người mới sớm hơn 2 tháng?',
        ],
      },
      assume: [
        {
          text: 'Thuế 20%',
          source: 'Chon',
        },
        {
          text: 'Lương tăng 6%',
          source: 'Uoc',
        },
        {
          text: 'Không vay',
          source: 'Chu',
        },
        {
          text: 'Tiền đầu năm 6,0 tỷ, trong đó 2,7 là tiền khách trả trước',
          source: 'Chu',
        },
        {
          text: 'Khách bỏ 12% một năm',
          source: 'Uoc',
        },
      ],
      pending: [
        'Thẻ 2: người chuyên lương tuyển mới hay chuyển người cũ sang?',
        'Nếu đi theo kịch bản thận trọng, khoản chia tháng 12 có giảm xuống 1,8 tỷ được không?',
        'Mùa quyết toán: thuê cộng tác viên hay tuyển đủ 6 người?',
      ],
      chat: {
        today: [
          {
            text: 'Kế hoạch nháp xong. Anh/chị đặt 34 tỷ, ba thẻ lấp được 3,6 trong 4,6 tỷ. Em đề xuất 33,0 làm đích chuẩn, 34 để vào bứt phá.',
            chips: ['Lấy 33,0 làm chuẩn', 'Giữ 34, thêm thẻ'],
          },
          {
            text: 'Tài khoản có 6,0 tỷ nhưng 2,7 tỷ là tiền khách trả trước cho việc chưa làm. Em so ngưỡng với tiền rảnh 3,3 tỷ.',
            chips: ['Xem bảng tiền'],
          },
        ],
        'sheet-2': [
          {
            text: 'Doanh thu đến từ khách trả đều theo tháng, nên cầu tách khách bỏ, khách mới và tăng giá. Còn 1,0 tỷ chưa có việc đứng sau.',
            chips: [],
          },
        ],
        'sheet-4': [
          {
            text: 'Thẻ 3 gần như hòa vốn trong năm, hoàn vốn khoảng tháng 1/2028. Em không ép thẻ có lãi trong năm vì khách ở lại nhiều năm.',
            chips: [],
          },
        ],
        'sheet-3': [
          {
            text: 'Sức đo bằng giờ công. Nếu giữ 36 người, quý 1/2028 lên 128%. Em đề xuất tuyển 6 người rải từ tháng 6.',
            chips: ['Xem tháng cao điểm'],
          },
        ],
        'sheet-6': [
          {
            text: 'Đường trên là tiền trong tài khoản, đường dưới là tiền rảnh. Phần giữa là tiền của khách, không dùng để chi.',
            chips: [],
          },
        ],
        'sheet-7': [
          {
            text: 'Kịch bản thận trọng làm tiền rảnh xuống 1,7 tỷ, dưới ngưỡng. Em đã ghi sẵn 2 phương án.',
            chips: [],
          },
        ],
      },
    },
  },
  extra: {
    threshold: 2,
    leakCard: 1,
    bars: [16, 11, 4, 0, 0, 0, 0],
    have: '31 trên 87 mục',
    time: '1 phút 52 giây',
    done: '9 trang web, 4 tin tuyển dụng và 14 mục khảo sát ngành dịch vụ kế toán',
    pick: ['Lấy 33,0 làm chuẩn', 'Giữ 34, thêm thẻ'],
    picked: 'Đã lấy 33,0 tỷ làm đích chuẩn. 34 tỷ để ở kịch bản bứt phá.',
    pickedKeep:
      'Giữ đích 34 tỷ. Em mở thẻ 4 nháp để lấp 1,0 tỷ còn thiếu; anh/chị cho em biết việc gì.',
    flagDocs: ['today', 'leaks', 'sheet-2', 'sheet-7'],
    warn: {
      'sheet-7': 'Kịch bản thận trọng: tiền rảnh dưới ngưỡng',
    },
    market: [
      {
        label: 'Doanh nghiệp mới ở TP.HCM',
        value: '+8%',
        note: 'mỗi năm · phần tự tăng của việc một lần',
        source: 'Web',
      },
      {
        label: 'Theo nhịp cũ',
        value: '29,4 tỷ',
        note: 'năm 2027, chưa có thẻ',
        source: 'Tinh',
      },
      {
        label: 'Đích chuẩn',
        value: '33,0 tỷ',
        note: '',
        source: 'Chon',
      },
      {
        label: 'Cao hơn nhịp cũ',
        value: '3,6 tỷ',
        note: 'thẻ 1, 2, 3 đứng sau',
        source: 'Tinh',
      },
    ],
    sliders: [
      {
        label: 'Khách bỏ gói mỗi năm',
        min: 5,
        max: 20,
        value: 12,
        unit: '%',
        upGood: false,
        effect: {
          label: 'Khoảng hở tới đích 34 tỷ',
          base: 4.6,
          at: 12,
          perUnit: 0.2,
          badAbove: 5,
          badNote: ' · khó lấp',
        },
      },
      {
        label: 'Tăng giá gói tháng',
        min: 0,
        max: 10,
        value: 5,
        unit: '%',
        upGood: true,
        effect: {
          label: 'Doanh thu nền 2027',
          base: 29.4,
          at: 5,
          perUnit: 0.218,
        },
      },
    ],
  },
  checks: {
    draft: false,
    failures: [],
  },
};
