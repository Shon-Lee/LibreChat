import type { CeoEaSystem, CeoEaCapability, CeoEaDecisionRecord } from 'librechat-data-provider';

/** Visible copy for the 7-stage decision console (Vietnamese defaults), one table like viz/copy.ts. */
export const EA = {
  title: 'Bản đồ Kiến trúc & Quyết định',
  sub: 'Từ năng lực đang rò tiền tới phiếu quyết định và lộ trình chuyển đổi.',
  themeLight: 'Sáng',
  themeDark: 'Tối',
  themeGroup: 'Giao diện',
  presetGroup: 'Kiểu vẽ',
  priority: 'Ưu tiên tối ưu',
  draftNote: 'Bản nháp dựng từ hồ sơ công ty; lựa chọn của bạn hiện ngay trên màn hình này.',
  stagesLabel: '7 chặng ra quyết định',
  mapTitle: 'Bản đồ năng lực',
  mapSub: 'Mỗi ô là một năng lực, tô màu theo sức khỏe. Bấm một ô để xem hồ sơ.',
  mapFallback: 'Chưa vẽ được bản đồ, đang hiện danh sách năng lực.',
  totalLeak: 'Tổng đang rò',
  passportKicker: 'HỒ SƠ NĂNG LỰC',
  closePassport: 'Đóng hồ sơ năng lực',
  domain: 'Mảng',
  health: 'Sức khỏe',
  nature: 'Tính chất',
  tools: 'Đang dùng',
  target: 'Chuẩn mới',
  money: 'Tác động mỗi năm',
  openFlow: 'Mở luồng việc liên quan',
  noFlow: 'Chưa gắn luồng việc',
  rationalizeTitle: 'Đang dùng rời rạc → Chuẩn hóa về 1 sổ chuẩn',
  rationalizeEmpty: 'Không còn công cụ trùng cần gọt.',
  toolsCount: (n: number) => `${n} công cụ rời`,
  decisionTitle: 'Phiếu quyết định 1 trang',
  decisionSub: 'So ba cách trên cùng một trang, rồi chốt một cách.',
  decisionEmpty: 'Chưa có quyết định nào cần chốt.',
  decisionPick: 'Chọn phiếu quyết định',
  viewpointGroup: 'Góc nhìn',
  viewCeo: 'Góc nhìn Chủ DN',
  viewFinance: 'Góc nhìn Tài chính',
  viewOps: 'Góc nhìn Vận hành',
  criteria: 'Tiêu chí chọn',
  doNothing: (loss: string) => `Không làm gì: mất ${loss}/năm`,
  optionA: 'Phương án A (Khuyên dùng)',
  optionB: 'Phương án B (Dự phòng)',
  rowUpfront: 'Chi phí đầu tư đầu',
  rowMonthly: 'Chi phí duy trì/tháng',
  rowPayback: 'Hoàn vốn',
  rowWins: 'Được gì',
  rowGivesUp: 'Đánh đổi gì',
  rowRisk: 'Rủi ro & Cách giảm',
  rowRevisit: 'Điều kiện xét lại',
  owner: 'Người chịu trách nhiệm',
  choose: 'Chốt phương án này',
  chosen: 'Đã chốt',
  chosenToast: 'Đã chốt phương án',
  saveFailed: 'Chưa lưu được, vui lòng thử lại.',
  draftSaved: 'Đã ghi trên bản nháp của màn hình này.',
  payback: (months: number) => (months >= 120 ? 'Chưa hoàn vốn' : `${months} tháng`),
  roadmapTitle: 'Lộ trình chuyển đổi',
  roadmapSub: 'Bấm một việc để đổi trạng thái: Dự kiến → Đang chạy → Hoàn tất.',
  roadmapFallback: 'Chưa vẽ được lộ trình, đang hiện danh sách việc.',
  roadmapOverflow: 'Việc thêm chưa lên sơ đồ',
  statusToast: 'Đã đổi trạng thái',
} as const;

export const PRIORITY_LABEL: Record<CeoEaSystem['optimizationPriority'], string> = {
  cash_safety: 'An toàn tiền mặt',
  unit_cost: 'Hạ giá thành mỗi đơn',
  delivery_speed: 'Giao việc nhanh hơn',
  stability: 'Vận hành ổn định',
  customer_retention: 'Giữ chân khách',
};

export const NATURE_LABEL: Record<CeoEaCapability['nature'], string> = {
  differentiating: 'Lợi thế cốt lõi, tự giữ',
  commodity: 'Việc phổ thông, chuẩn hóa',
  exiting: 'Sắp bỏ',
};

export const URGENCY_LABEL: Record<CeoEaDecisionRecord['urgency'], string> = {
  now: 'Cần chốt ngay',
  next: 'Chốt trong quý',
  later: 'Chốt sau',
};

export const STAGES = [
  { id: 'ea-stage-priority', label: 'Chọn ưu tiên' },
  { id: 'ea-stage-map', label: 'Vẽ năng lực' },
  { id: 'ea-stage-trim', label: 'Gọt công cụ trùng' },
  { id: 'ea-stage-rules', label: 'Nguyên tắc đường ray' },
  { id: 'ea-stage-decide', label: 'Phiếu quyết định' },
  { id: 'ea-stage-roadmap', label: 'Lộ trình' },
  { id: 'ea-stage-exceptions', label: 'Ngoại lệ & xét lại' },
] as const;

export const PRESET_LABEL = {
  'signal-flow': 'Dòng tín hiệu',
  blueprint: 'Bản vẽ kỹ thuật',
  classic: 'Cổ điển',
} as const;
