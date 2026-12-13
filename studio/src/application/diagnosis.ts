import type {
  BusinessInput,
  FinancialReport,
} from "../../../src/domain/index.ts";
export function diagnoseBusiness(input: BusinessInput, r: FinancialReport) {
  const noActivity = r.revenueCents === 0 && r.totalCostsCents === 0;
  const netContribution =
    r.contributionCents -
    (input.tax.base === "revenue" ? r.variableTaxCents : 0);
  const title = noActivity
    ? "Пока нет финансовой активности"
    : r.profitCents < 0
      ? "Расходы превышают выручку"
      : r.profitCents === 0
        ? "Бизнес работает в ноль"
        : "Бизнес приносит прибыль";
  const priority =
    input.orders === 0
      ? "Сначала проверьте спрос и возможность выполнить первые заказы. Рост чека без заказов не создаст выручку."
      : netContribution <= 0
        ? "Сначала проверьте цену, себестоимость, комиссии и налог с выручки. Дополнительные заказы могут увеличивать убыток."
        : r.profitCents < 0
          ? "Выручка покрывает переменные затраты и налог с выручки, но не все остальные расходы. Проверьте загрузку и постоянные статьи."
          : "Сравните рост среднего чека, дополнительные заказы и снижение затрат. Выбирайте проверяемое допущение, а не только большую цифру.";
  return {
    title,
    priority,
    noActivity,
    margin: r.profitMargin,
    utilization: r.capacityUtilization,
    freeCapacity:
      input.capacity === null ? null : input.capacity - input.orders,
    warnings: [
      ...(input.capacity === null
        ? [
            "Мощность неизвестна: рост числа заказов пока не подтверждён ресурсами.",
          ]
        : []),
      ...(input.capacity !== null && input.orders === input.capacity
        ? [
            "Указанная мощность занята полностью. Рост заказов потребует изменения ресурсов; его расходы нужно учесть отдельно.",
          ]
        : []),
      ...(input.orders === 0
        ? [
            "Нет выполненных заказов; средние показатели спроса ещё не подтверждены.",
          ]
        : []),
      ...(r.profitCents < 0
        ? [
            "Положительная прибавка в сценарии может сократить убыток, не вывести бизнес в прибыль.",
          ]
        : []),
    ],
  };
}
