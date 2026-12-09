import { itemKey, monthId, MONTHS } from './core';
import { capFirst } from './format';
import type { BuildCtx } from './core';

export const expandId = (optionId: string): string => `expand.${optionId}`;

export function peakCapacityLabel(resourceName: string): string {
  switch (resourceName) {
    case 'giờ máy':
      return 'Mức sử dụng cao nhất của máy';
    case 'sức chứa kho':
      return 'Mức sử dụng kho cao nhất';
    case 'ghế lớp':
      return 'Mức lấp đầy chỗ học cao nhất';
    case 'giờ tính phí':
      return 'Mức dùng giờ làm việc cao nhất';
    case 'hạ tầng':
      return 'Mức sử dụng hạ tầng cao nhất';
    default:
      return `Mức sử dụng cao nhất (${resourceName})`;
  }
}

/**
 * Trần năng lực thực tế (T3): tải theo từng tháng, tháng nào vượt trần thì chặn sản lượng
 * theo tỷ lệ, ghi rõ tháng vượt và vốn mở rộng cần có.
 * Giả định `expand.<mã>` bằng 0 là chưa mở rộng, bằng m là chi vốn ở tháng m và có hiệu lực sau thời gian chờ.
 */
export function buildCapacity(ctx: BuildCtx): void {
  const { company, add, dep } = ctx;
  const cap = company.capacity;
  const optionIds = cap.expandOptions.map((o) => expandId(o.id));
  const optionDeps = dep(...optionIds);

  add({
    id: 'capacity.ceiling',
    label: `Trần ${cap.resourceName} mỗi tháng`,
    unit: cap.unitLabel,
    tier: 3,
    deps: [],
    compute: () => cap.ceilingPerPeriod,
  });

  const usageItems = company.items.filter((it) => (cap.usagePerUnit[it.id] ?? 0) > 0);

  for (const k of MONTHS) {
    add({
      id: monthId('capacity.ceiling', k),
      label: `Trần ${cap.resourceName} tháng ${k}`,
      unit: cap.unitLabel,
      tier: 3,
      deps: ['capacity.ceiling', ...optionDeps],
      compute: (g) => {
        let c = g('capacity.ceiling');
        for (const o of cap.expandOptions) {
          const id = expandId(o.id);
          if (!ctx.assumptionIds.has(id)) {
            continue;
          }
          const start = Math.round(g(id));
          if (start > 0 && k >= start + o.leadMonths) {
            c += o.addCeiling;
          }
        }
        return c;
      },
    });
    add({
      id: monthId('capacity.expandCapex', k),
      label: `Vốn mở rộng ${cap.resourceName} tháng ${k}`,
      unit: 'dong',
      tier: 3,
      deps: optionDeps,
      integer: true,
      compute: (g) => {
        let c = 0;
        for (const o of cap.expandOptions) {
          const id = expandId(o.id);
          if (ctx.assumptionIds.has(id) && Math.round(g(id)) === k) {
            c += o.capex;
          }
        }
        return c;
      },
    });
    const demandIds = usageItems.map((it) => monthId(`item.${itemKey(it.id)}.demand`, k));
    add({
      id: monthId('capacity.used', k),
      label: `Nhu cầu ${cap.resourceName} tháng ${k}`,
      unit: cap.unitLabel,
      tier: 3,
      deps: demandIds,
      compute: (g) => usageItems.reduce((s, it) => s + g(monthId(`item.${itemKey(it.id)}.demand`, k)) * (cap.usagePerUnit[it.id] ?? 0), 0),
    });
    add({
      id: monthId('capacity.factor', k),
      label: `Tỷ lệ đáp ứng ${cap.resourceName} tháng ${k}`,
      unit: 'ratio',
      tier: 3,
      deps: [monthId('capacity.used', k), monthId('capacity.ceiling', k)],
      compute: (g) => {
        const used = g(monthId('capacity.used', k));
        const ceil = g(monthId('capacity.ceiling', k));
        return used > ceil && used > 0 ? ceil / used : 1;
      },
    });
    add({
      id: monthId('capacity.over', k),
      label: `${capFirst(cap.resourceName)} vượt mức tối đa tháng ${k}`,
      unit: cap.unitLabel,
      tier: 3,
      deps: [monthId('capacity.used', k), monthId('capacity.ceiling', k)],
      compute: (g) => Math.max(0, g(monthId('capacity.used', k)) - g(monthId('capacity.ceiling', k))),
    });
  }

  const overIds = MONTHS.map((k) => monthId('capacity.over', k));
  const usedIds = MONTHS.map((k) => monthId('capacity.used', k));
  const ceilIds = MONTHS.map((k) => monthId('capacity.ceiling', k));
  const soldIds: string[] = [];
  for (const it of usageItems) {
    for (const k of MONTHS) {
      soldIds.push(monthId(`item.${itemKey(it.id)}.volume`, k));
    }
  }

  add({
    id: 'capacity.breach',
    label: 'Có tháng vượt trần năng lực',
    unit: 'flag',
    tier: 3,
    deps: overIds,
    compute: (g) => (overIds.some((id) => g(id) > 1e-9) ? 1 : 0),
  });
  add({
    id: 'capacity.breachMonths',
    label: 'Số tháng vượt trần',
    unit: 'count',
    tier: 3,
    deps: overIds,
    compute: (g) => overIds.filter((id) => g(id) > 1e-9).length,
  });
  add({
    id: 'capacity.firstBreachMonth',
    label: 'Tháng đầu tiên vượt trần',
    unit: 'count',
    tier: 3,
    deps: overIds,
    compute: (g) => {
      const idx = overIds.findIndex((id) => g(id) > 1e-9);
      return idx < 0 ? 0 : idx + 1;
    },
  });
  add({
    id: 'capacity.peakUtil',
    label: peakCapacityLabel(cap.resourceName),
    unit: 'ratio',
    tier: 3,
    deps: [...usedIds, ...ceilIds],
    compute: (g) => Math.max(...MONTHS.map((k) => (g(ceilIds[k - 1]) > 0 ? g(usedIds[k - 1]) / g(ceilIds[k - 1]) : 0))),
  });
  add({
    id: 'capacity.demandUtil',
    label: 'Nhu cầu so với trần cả năm',
    unit: 'ratio',
    tier: 3,
    deps: [...usedIds, ...ceilIds],
    compute: (g) => {
      const c = ceilIds.reduce((s, id) => s + g(id), 0);
      return c > 0 ? usedIds.reduce((s, id) => s + g(id), 0) / c : 0;
    },
  });
  add({
    id: 'capacity.util',
    label: `Tải ${cap.resourceName} thực chạy`,
    unit: 'ratio',
    tier: 3,
    deps: [...soldIds, ...ceilIds],
    compute: (g) => {
      const c = ceilIds.reduce((s, id) => s + g(id), 0);
      if (c <= 0) {
        return 0;
      }
      let used = 0;
      for (const it of usageItems) {
        const key = itemKey(it.id);
        for (const k of MONTHS) {
          used += g(monthId(`item.${key}.volume`, k)) * (cap.usagePerUnit[it.id] ?? 0);
        }
      }
      return used / c;
    },
  });
  add({
    id: 'capacity.overflow',
    label: `${capFirst(cap.resourceName)} vượt khả năng đáp ứng cả năm`,
    unit: cap.unitLabel,
    tier: 3,
    deps: overIds,
    compute: (g) => overIds.reduce((s, id) => s + g(id), 0),
  });
  add({
    id: 'capacity.expandNeeded',
    label: `${capFirst(cap.resourceName)} cần mở thêm ở tháng cao điểm`,
    unit: cap.unitLabel,
    tier: 3,
    deps: overIds,
    compute: (g) => Math.max(0, ...overIds.map((id) => g(id))),
  });
  add({
    id: 'capacity.capexNeeded',
    label: 'Vốn mở rộng cần có để không chặn sản lượng',
    unit: 'dong',
    tier: 3,
    deps: ['capacity.expandNeeded'],
    integer: true,
    compute: (g) => {
      const need = g('capacity.expandNeeded');
      if (need <= 0 || cap.expandOptions.length === 0) {
        return 0;
      }
      const best = cap.expandOptions
        .filter((o) => o.addCeiling > 0)
        .sort((a, b) => a.capex / a.addCeiling - b.capex / b.addCeiling)[0];
      return best ? Math.ceil(need / best.addCeiling) * best.capex : 0;
    },
  });
  const blockedIds = company.items.map((it) => `item.${itemKey(it.id)}.blocked`);
  add({
    id: 'capacity.blockedUnits',
    label: 'Sản lượng bị chặn do trần năng lực',
    unit: 'unit',
    tier: 3,
    deps: blockedIds,
    compute: (g) => blockedIds.reduce((s, id) => s + g(id), 0),
  });
}
