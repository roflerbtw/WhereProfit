import { useCurrency } from "../currency.tsx";
import { useState, useRef } from "react";
import type { FinancialModel } from "../model.ts";
import { percentage } from "../model.ts";
import { PLAN_STEPS, experimentEndDate } from "../application/experiment.ts";
import { Icon } from "./Common.tsx";
export function ExperimentPlan({
  model: m,
  onActual,
  onResult,
  onDemoActual,
}: {
  model: FinancialModel;
  onActual: () => void;
  onResult: () => void;
  onDemoActual: () => void;
}) {
  const { money, deltaMoney } = useCurrency();
  const [dateError, setDateError] = useState(false);
  const [pickerHelp, setPickerHelp] = useState<string | null>(null);
  const supportsPicker = "showPicker" in HTMLInputElement.prototype;
  const dateInput = useRef<HTMLInputElement>(null);
  const e = m.experiment!;
  const details = m.planDetails;
  const end = experimentEndDate(details.startDate, e.baseline.periodDays);
  const change = (patch: Partial<typeof details>) =>
    m.setPlanDetails((previous) => ({ ...previous, ...patch }));
  const delta = e.forecastReport.profitCents - e.baselineReport.profitCents;
  return (
    <div className="experiment-layout">
      <section className="plan-main" aria-labelledby="plan-title">
        <span className="section-label">Зафиксированный прогноз</span>
        <h2 id="plan-title">{e.label}</h2>
        <p className="secondary-copy">
          Прогноз не меняется при просмотре других гипотез. База и условия
          сохраняются в этом браузере вместе с планом и фактическими
          результатами.
        </p>
        <div className="plan-settings">
          <label>
            Кто проверяет (необязательно)
            <input
              name="owner"
              maxLength={80}
              value={details.owner}
              onChange={(event) => change({ owner: event.target.value })}
              autoComplete="off"
            />
          </label>
          <div className="date-field">
            <label htmlFor="experiment-start-date">Дата начала</label>
            <div
              className={`date-control ${supportsPicker ? "has-picker" : ""}`}
            >
              <input
                ref={dateInput}
                id="experiment-start-date"
                name="startDate"
                type="date"
                min="1900-01-01"
                max="2100-12-31"
                value={details.startDate}
                onChange={(event) => {
                  change({ startDate: event.target.value });
                  setDateError(false);
                  setPickerHelp(null);
                }}
                aria-invalid={dateError}
                aria-describedby="date-help"
              />
              {supportsPicker && (
                <button
                  type="button"
                  className="calendar-button"
                  aria-label="Открыть календарь даты начала"
                  title="Выбрать дату начала"
                  onClick={() => {
                    const input = dateInput.current;
                    if (!input) return;
                    input.focus();
                    try {
                      input.showPicker?.();
                    } catch {
                      setPickerHelp(
                        "Нажмите на само поле даты или введите дату вручную: браузер не открыл календарь.",
                      );
                    }
                  }}
                >
                  <Icon name="calendar" />
                </button>
              )}
            </div>
          </div>
          <p id="date-help">
            {dateError
              ? "Укажите корректную дату начала от 1900 до 2100 года."
              : pickerHelp
                ? pickerHelp
                : end
                  ? `Проверка за ${e.baseline.periodDays} дней, по ${end.split("-").reverse().join(".")}, включая дату начала.`
                  : "Укажите дату начала проверки."}
          </p>
        </div>
        <ol className="plan-steps">
          {PLAN_STEPS[e.id].map(([title, text], i) => (
            <li key={title}>
              <label>
                <input
                  type="checkbox"
                  checked={details.checks[i]}
                  onChange={(event) =>
                    change({
                      checks: details.checks.map((checked, index) =>
                        index === i ? event.target.checked : checked,
                      ),
                    })
                  }
                />
                <span>
                  <strong>{title}</strong>
                  <span>{text}</span>
                </span>
              </label>
            </li>
          ))}
        </ol>
        <label className="plan-notes">
          Что узнали и что проверить отдельно
          <textarea
            name="notes"
            maxLength={1000}
            rows={3}
            value={details.notes}
            onChange={(event) => change({ notes: event.target.value })}
            placeholder="Например: проверить отказы клиентов после изменения цены"
          />
        </label>
        <div className="plan-next">
          <button
            className="primary-button"
            onClick={() => {
              const year = Number(details.startDate.slice(0, 4));
              if (!end || year < 1900 || year > 2100) {
                setDateError(true);
                dateInput.current?.focus();
                return;
              }
              onActual();
            }}
          >
            {m.actual
              ? "Изменить фактические показатели"
              : "Внести фактические показатели"}
            <Icon name="arrow" />
          </button>
          {m.actual && (
            <button className="secondary-button" onClick={onResult}>
              Посмотреть результат
            </button>
          )}
          {m.demo && !m.actual && (
            <button className="quiet-button" onClick={onDemoActual}>
              Показать вымышленные факты демо
            </button>
          )}
        </div>
      </section>
      <aside className="experiment-summary" aria-label="Условия эксперимента">
        <dl>
          <div>
            <dt>Исходная прибыль</dt>
            <dd>{money(e.baselineReport.profitCents)}</dd>
          </div>
          <div>
            <dt>Прибыль по прогнозу</dt>
            <dd>{money(e.forecastReport.profitCents)}</dd>
          </div>
          <div className="summary-emphasis">
            <dt>Потенциальная прибавка</dt>
            <dd>{deltaMoney(delta)}</dd>
          </div>
          <div>
            <dt>Дополнительный бюджет</dt>
            <dd>{money(e.parameters.budget)}</dd>
          </div>
          <div>
            <dt>Все затраты экспериментов в прогнозе</dt>
            <dd>{money(e.forecast.experimentCostCents)}</dd>
          </div>
        </dl>
        <section className="break-even" aria-labelledby="break-title">
          <h3 id="break-title">Когда тест окупится?</h3>
          {e.breakEven.status === "reachable" ? (
            <>
              <strong data-break-even={e.breakEven.driver}>
                {e.breakEven.unit === "orders"
                  ? `${e.breakEven.driver} доп. заказов`
                  : money(e.breakEven.driver) +
                    (e.id === "price" ? " к чеку" : " экономии на заказе")}
              </strong>
              <p>
                Минимальный порог, чтобы с учётом бюджета прибыль была не ниже
                исходной. При остальных условиях этого плана.
              </p>
              {e.breakEven.driver === 0 && (
                <p>
                  Порог равен нулю: дополнительные затраты не требуют роста
                  этого показателя. Это ещё не подтверждает пользу гипотезы.
                </p>
              )}
            </>
          ) : (
            <p>{e.breakEven.reason}</p>
          )}
          <p>
            Это окупаемость изменения, а не точка выхода всего бизнеса из
            убытка.
          </p>
        </section>
        <details className="conditions-detail">
          <summary>
            Условия, которые нужно проверить: {e.conditions.length}
          </summary>
          <ul className="conditions-list">
            {e.conditions.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </details>
        {delta <= 0 && (
          <p className="caution-copy">
            При этих условиях положительной прибавки нет. Пересмотрите гипотезу
            перед затратами.
          </p>
        )}
        {e.forecastReport.profitCents < 0 && (
          <p className="caution-copy">
            Даже по прогнозу бизнес остаётся убыточным.
          </p>
        )}
      </aside>
    </div>
  );
}
export function ExperimentResult({
  model: m,
  onEdit,
  onPlan,
}: {
  model: FinancialModel;
  onEdit: () => void;
  onPlan: () => void;
}) {
  const { money, deltaMoney } = useCurrency();
  const e = m.experiment!,
    c = m.actualComparison!,
    a = m.actual!;
  const rows = [
    [
      "Выручка",
      e.baselineReport.revenueCents,
      c.forecast.revenueCents,
      c.actual.revenueCents,
    ],
    [
      "Все расходы и налоги",
      e.baselineReport.totalCostsCents,
      c.forecast.totalCostsCents,
      c.actual.totalCostsCents,
    ],
    [
      "Бюджеты экспериментов",
      e.baseline.experimentCostCents,
      e.forecast.experimentCostCents,
      a.experimentCostCents,
    ],
    [
      "Прибыль",
      e.baselineReport.profitCents,
      c.forecast.profitCents,
      c.actual.profitCents,
    ],
  ] as const;
  return (
    <section className="result-section">
      <div className="result-verdict">
        <span className="section-label">
          За одинаковые {e.baseline.periodDays} дней
        </span>
        <h2>
          {c.metForecast
            ? "Прогноз по прибыли достигнут."
            : c.baselineProfitDeltaCents === 0
              ? "Прибыль на уровне исходной базы, ниже прогноза."
              : c.metBaseline
                ? "Лучше исходной базы, ниже прогноза."
                : "Прибыль ниже исходной базы."}
        </h2>
        {c.actual.profitCents < 0 && (
          <p className="caution-copy">
            По факту бизнес остаётся убыточным. Улучшение относительно базы само
            по себе не означает выход в прибыль.
          </p>
        )}
        <p>
          {deltaMoney(c.profitDeviationCents)} к прогнозу;{" "}
          {deltaMoney(c.baselineProfitDeltaCents)} к исходной прибыли.
        </p>
        <p className="secondary-copy">
          Это сравнение результатов периода, а не доказательство, что изменение
          вызвано только экспериментом. Проверьте сезонность, спрос, качество и
          прочие расходы.
        </p>
      </div>
      <div className="result-table-wrap">
        <table className="result-table">
          <caption>Исходная база, зафиксированный прогноз и факт</caption>
          <thead>
            <tr>
              <th scope="col">Показатель</th>
              <th scope="col">До</th>
              <th scope="col">Прогноз</th>
              <th scope="col">Факт</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([name, before, forecast, actual]) => (
              <tr key={name}>
                <th scope="row">
                  {name}
                  {name === "Бюджеты экспериментов" && (
                    <small>Уже включены во все расходы</small>
                  )}
                </th>
                <td>{money(before)}</td>
                <td>{money(forecast)}</td>
                <td>{money(actual)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dl className="actual-details">
        <div>
          <dt>Отклонение прибыли от прогноза</dt>
          <dd data-deviation={c.profitDeviationCents}>
            {c.profitDeviationRatio === null
              ? "Процент не определён при нулевом или отрицательном прогнозе"
              : percentage(c.profitDeviationRatio)}
          </dd>
        </div>
        <div>
          <dt>Изменение прибыли относительно базы</dt>
          <dd data-baseline-delta={c.baselineProfitDeltaCents}>
            {c.baselineProfitDeltaRatio === null
              ? "Процент не определён при нулевой или отрицательной базе"
              : percentage(c.baselineProfitDeltaRatio)}
          </dd>
        </div>
      </dl>
      <div className="result-next">
        <div>
          <h3>Что проверить дальше</h3>
          <p>
            {!c.metBaseline
              ? "Проверьте расходы и причины снижения прибыли. Не увеличивайте бюджет только на основании прогноза."
              : !c.metForecast
                ? "Разберите отклонения по заказам, чеку и затратам. Уточните допущения до повторного теста."
                : "Проверьте устойчивость результата и качество услуги ещё в одном сопоставимом периоде, прежде чем расширять эксперимент."}
          </p>
        </div>
        <button className="secondary-button" onClick={onEdit}>
          Исправить фактические данные
        </button>
        <button className="quiet-button" onClick={onPlan}>
          Вернуться к плану
        </button>
      </div>
    </section>
  );
}
