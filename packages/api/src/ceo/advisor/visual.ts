import type { CeoActiveSkill, CeoVisualBlock } from 'librechat-data-provider';
import type { DomainProfile } from './domain';
import { DOMAIN_FLOW_SEEDS } from './flowseeds';
import { formatMoney } from './numbers';

export interface VisualInput {
  skill: CeoActiveSkill;
  domain: DomainProfile;
  /** Only numbers the owner stated may drive the money charts. */
  cashVnd: number | null;
  burnVnd: number | null;
  revenueVnd: number | null;
}

const MONTH_INFLOW_SHARE = 0.82;

function waterfall(input: VisualInput): CeoVisualBlock | null {
  const { cashVnd, burnVnd, revenueVnd } = input;
  if (cashVnd == null || burnVnd == null || cashVnd <= 0 || burnVnd <= 0) {
    return null;
  }
  const inflow = revenueVnd ? Math.round((revenueVnd / 12) * MONTH_INFLOW_SHARE) : 0;
  const end = cashVnd - burnVnd + inflow;
  const steps: Extract<CeoVisualBlock, { type: 'waterfall_bridge' }>['steps'] = [
    { label: 'Tiền hiện có', valueVnd: cashVnd, kind: 'start' },
    { label: 'Chi cố định 1 tháng', valueVnd: -burnVnd, kind: 'minus' },
  ];
  if (inflow > 0) {
    steps.push({ label: 'Tiền thu dự kiến 1 tháng', valueVnd: inflow, kind: 'plus' });
  }
  steps.push({ label: 'Còn lại cuối tháng', valueVnd: end, kind: 'total' });
  return {
    type: 'waterfall_bridge',
    title: 'Tiền đi đâu trong tháng tới',
    steps,
    takeaway:
      end < burnVnd
        ? `Cuối tháng còn ${formatMoney(Math.max(0, end))}, chưa đủ chi một tháng nữa. Cần thu nợ sớm hoặc hoãn khoản chi chưa gấp.`
        : `Cuối tháng còn ${formatMoney(end)}, đủ chi hơn một tháng.`,
  };
}

function ranking(input: VisualInput): CeoVisualBlock | null {
  const { revenueVnd } = input;
  if (!revenueVnd || revenueVnd <= 0) {
    return null;
  }
  const seed = DOMAIN_FLOW_SEEDS[input.domain.key].whale;
  const scale = Math.min(5, Math.max(0.2, revenueVnd / 10e9));
  const round = (value: number) => Math.round((value * scale) / 1e6) * 1e6;
  const rows = [...seed.good, ...seed.bad].map(([label, value]) => ({
    label,
    valueVnd: round(value),
  }));
  return {
    type: 'diverging_ranking',
    title: `Nhóm ${input.domain.customerNoun} nuôi lãi và nhóm ăn lãi`,
    axisLabel: 'Lãi giữ lại mỗi năm sau chi phí giam vốn',
    rows,
    takeaway:
      'Số minh họa theo mức thường gặp của ngành, chưa phải số thật của anh/chị. Gửi bảng doanh thu theo khách để em xếp lại bằng số thật.',
  };
}

function options(input: VisualInput): CeoVisualBlock | null {
  const { cashVnd, burnVnd, revenueVnd } = input;
  if (!cashVnd || !burnVnd || cashVnd <= 0 || burnVnd <= 0) {
    return null;
  }
  const bet = DOMAIN_FLOW_SEEDS[input.domain.key].bets[0];
  const focus = Math.max(
    1e6,
    Math.min(Math.round(((revenueVnd ?? burnVnd * 12) * bet.capShare) / 1e6) * 1e6, cashVnd * 0.3),
  );
  const expand = Math.min(cashVnd * 0.8, burnVnd * 6);
  const runway = (spend: number) => Math.round(((cashVnd - spend) / burnVnd) * 10) / 10;
  return {
    type: 'option_stress_table',
    title: 'Ba hướng đi, thử bằng một tháng bán kém',
    options: [
      {
        key: 'A',
        label: 'Giữ tiền, sửa việc đang rò',
        upfrontCashVnd: 0,
        paybackMonths: null,
        stressRunwayMonths: runway(0),
        verdict: 'An toàn nhất, nhưng chậm.',
      },
      {
        key: 'B',
        label: bet.title,
        upfrontCashVnd: focus,
        paybackMonths: null,
        stressRunwayMonths: runway(focus),
        verdict: 'Thử nhỏ trước, có điều kiện dừng.',
        recommended: true,
      },
      {
        key: 'C',
        label: 'Mở rộng mạnh một lần',
        upfrontCashVnd: expand,
        paybackMonths: null,
        stressRunwayMonths: runway(expand),
        verdict: runway(expand) < 3 ? 'Tiền còn lại quá mỏng, chưa nên.' : 'Cần canh kỹ tiền mặt.',
      },
    ],
    stressNote:
      'Số tháng tiền còn lại tính sau khi bỏ vốn, chưa cộng doanh thu mới. Thời gian hoàn vốn cần số liệu thật nên em để trống.',
  };
}

function tree(input: VisualInput): CeoVisualBlock {
  const seed = DOMAIN_FLOW_SEEDS[input.domain.key];
  return {
    type: 'causal_tree',
    title: 'Lãi bị rò ở đâu',
    root: { label: 'Lãi và tiền giữ lại' },
    branches: seed.flows.slice(0, 4).map((flow) => ({
      label: flow.title,
      value: flow.health[1],
      children: [
        {
          label: flow.gap.title,
          flowSlug: flow.slug,
          stepOrder: flow.gap.step,
        },
      ],
    })),
  };
}

function patch(input: VisualInput): CeoVisualBlock {
  const flow = DOMAIN_FLOW_SEEDS[input.domain.key].flows[0];
  return {
    type: 'before_after_patch',
    title: 'Sửa một chỗ trong tuần này',
    flowSlug: flow.slug,
    before: { title: flow.weekFix.before, detail: flow.gap.title },
    after: { title: flow.weekFix.after, detail: flow.weekFix.task },
    habitWeeksRequired: 4,
  };
}

function bonus(input: VisualInput): CeoVisualBlock {
  const { hazard } = DOMAIN_FLOW_SEEDS[input.domain.key];
  return {
    type: 'before_after_patch',
    title: 'Sửa cách thưởng để không kéo lệch',
    before: { title: hazard.rule, detail: hazard.hazard },
    after: { title: 'Thưởng theo lãi đã thu tiền', detail: hazard.formula },
  };
}

function script(input: VisualInput): CeoVisualBlock {
  return {
    type: 'action_script_card',
    title: 'Tin nhắn nhắc nợ để gửi ngay',
    channel: 'zalo',
    body: input.domain.debtScript,
    ladder: [
      { step: 'Trước hạn 3 ngày', text: 'Nhắn nhắc lịch thanh toán, đính kèm bảng đối chiếu.' },
      { step: 'Đúng hạn', text: 'Gọi điện hỏi ngày chuyển khoản cụ thể.' },
      { step: 'Quá hạn 7 ngày', text: 'Chủ gọi trực tiếp và tạm dừng nhận đơn mới.' },
    ],
  };
}

/** Deterministic charts for a consulting reply, drawn only from numbers the owner gave. */
export function buildVisualBlocks(input: VisualInput): CeoVisualBlock[] {
  const block = (() => {
    switch (input.skill) {
      case 'triage-cash':
        return waterfall(input);
      case 'whale-curve':
        return ranking(input);
      case 'options-gate':
      case 'capex-gate':
        return options(input);
      case 'diagnose':
      case 'sbsc-map':
      case 'apqc-breakdown':
        return tree(input);
      case 'negotiate':
        return script(input);
      case 'org-bonus':
        return bonus(input);
      default:
        return null;
    }
  })();
  const extra = input.skill === 'diagnose' ? patch(input) : null;
  return [block, extra].filter((item): item is CeoVisualBlock => item != null);
}
