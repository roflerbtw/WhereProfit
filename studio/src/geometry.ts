import type { FinancialReport } from "../../src/domain/types.ts";
export const FLOW_SPAN = 180;
export type FlowId = "variable" | "overhead" | "tax" | "profit";
export interface FlowBand {
  id: FlowId;
  label: string;
  amount: number;
  share: number;
  thickness: number;
  path: string;
  targetY: number;
}
/** Geometry only. Every currency amount comes from the unchanged domain report. */
export function flowGeometry(report: FinancialReport) {
  const amounts = [
    {
      id: "variable" as const,
      label: "Выполнение услуг",
      amount: report.variableCostsCents + report.revenueFeesCents,
    },
    {
      id: "overhead" as const,
      label: "Работа бизнеса",
      amount:
        report.fixedCostsCents +
        report.additionalFixedCostsCents +
        report.experimentCostCents,
    },
    {
      id: "tax" as const,
      label: "Налоги и взносы",
      amount: report.totalTaxCents,
    },
    {
      id: "profit" as const,
      label: "Остаётся в бизнесе",
      amount: Math.max(report.profitCents, 0),
    },
  ];
  const total = amounts.reduce((sum, item) => sum + item.amount, 0);
  const deficit = Math.max(-report.profitCents, 0);
  const revenueShare = total > 0 ? report.revenueCents / total : 0;
  let cursor = 360 - FLOW_SPAN / 2;
  const bands: FlowBand[] = amounts.map((item, index) => {
    const share = total > 0 ? item.amount / total : 0;
    const thickness = share * FLOW_SPAN;
    const targetY = 135 + index * 150;
    const fromTop = cursor,
      fromBottom = cursor + thickness;
    const toTop = targetY - thickness / 2,
      toBottom = targetY + thickness / 2;
    cursor = fromBottom;
    const path = `M 240 ${fromTop} C 470 ${fromTop} 570 ${toTop} 970 ${toTop} L 970 ${toBottom} C 570 ${toBottom} 470 ${fromBottom} 240 ${fromBottom} Z`;
    return { ...item, share, thickness, path, targetY };
  });
  return {
    bands,
    total,
    deficit,
    revenueShare,
    revenueThickness: revenueShare * FLOW_SPAN,
    deficitThickness: total > 0 ? (deficit / total) * FLOW_SPAN : 0,
    sourceY: 270,
    span: total > 0 ? FLOW_SPAN : 0,
  };
}
