import { useCurrency } from "../currency.tsx";
import type { FinancialModel } from "../model.ts";
import { percentage, SCENARIOS } from "../model.ts";
import { diagnoseBusiness } from "../application/diagnosis.ts";
import type { GrowthId } from "../application/growth.ts";
import { Icon } from "./Common.tsx";
export function Diagnosis({
  model: m,
  onNext,
}: {
  model: FinancialModel;
  onNext: () => void;
}) {
  const { money } = useCurrency();
  const d = diagnoseBusiness(m.base, m.baseReport);
  return (
    <section className="diagnosis-section" aria-labelledby="diagnosis-title">
      <div className="diagnosis-summary">
        <span className="section-label">Что говорят цифры</span>
        <h2 id="diagnosis-title">{d.title}</h2>
        <p>{d.priority}</p>
        <button className="primary-button" onClick={onNext}>
          Сравнить гипотезы
          <Icon name="arrow" />
        </button>
      </div>
      <dl className="diagnostic-ledger">
        <div>
          <dt>
            Доля прибыли в выручке
            <small>После указанных расходов и налогов</small>
          </dt>
          <dd>{d.margin === null ? "Нет выручки" : percentage(d.margin)}</dd>
        </div>
        <div>
          <dt>
            Остаётся после выполнения заказов
            <small>
              Выручка минус переменные расходы и комиссии; налоги ещё не вычтены
            </small>
          </dt>
          <dd>{money(m.baseReport.contributionCents)}</dd>
        </div>
        <div>
          <dt>
            Загрузка мощности
            <small>
              {d.freeCapacity === null
                ? "Мощность не указана"
                : `Свободно ${d.freeCapacity} заказов за период`}
            </small>
          </dt>
          <dd>
            {d.utilization === null ? "Неизвестна" : percentage(d.utilization)}
          </dd>
        </div>
        <div>
          <dt>
            Общие расходы за период
            <small>Включая бюджеты экспериментов и налоги</small>
          </dt>
          <dd>{money(m.baseReport.totalCostsCents)}</dd>
        </div>
      </dl>
      {d.warnings.length > 0 && (
        <ul className="diagnostic-warnings">
          {d.warnings.map((w) => (
            <li key={w}>
              <Icon name="info" size={18} />
              {w}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
export function HypothesisComparison({
  model: m,
  onSelect,
}: {
  model: FinancialModel;
  onSelect: (id: GrowthId) => void;
}) {
  const { money, deltaMoney } = useCurrency();
  const names = m.bestIds.map((id) => SCENARIOS.find((s) => s.id === id)!.name);
  return (
    <section className="hypothesis-section" aria-labelledby="comparison-title">
      <div className="comparison-intro">
        <span className="section-label">Три независимых направления</span>
        <h2 id="comparison-title">Где эффект больше?</h2>
        <p>
          {m.bestIds.length
            ? `${names.join(" / ")}: ${deltaMoney(m.bestEffect)} при введённых допущениях.${m.bestIds.length > 1 ? " Эффекты совпадают." : ""}`
            : "При текущих допущениях положительного эффекта нет."}
        </p>
        <p className="secondary-copy">
          Это сравнение чистой прибавки за одинаковый период с учётом бюджетов.
          Оно не оценивает вероятность успеха. Эффекты трёх гипотез не
          складываются.
        </p>
      </div>
      <ol className="hypothesis-comparison">
        {m.entries.map((entry, i) => (
          <li
            key={entry.id}
            data-candidate={entry.id}
            className={entry.id === m.scenario ? "chosen" : ""}
          >
            <div className="hypothesis-name">
              <span className="row-index">0{i + 1}</span>
              <h3>{entry.label}</h3>
              {m.bestIds.includes(entry.id) && (
                <span className="best-label">
                  Наибольший эффект при допущениях
                </span>
              )}
            </div>
            <div className="comparison-number">
              <span>Изменение прибыли</span>
              <strong>
                {entry.result
                  ? deltaMoney(entry.result.profitDeltaCents)
                  : "Нет расчёта"}
              </strong>
            </div>
            <div className="comparison-number">
              <span>Прибыль по сценарию</span>
              <strong>
                {entry.result ? money(entry.result.report.profitCents) : "—"}
              </strong>
            </div>
            <div className="hypothesis-condition">
              <span>
                {entry.parameters
                  ? `Бюджет теста: ${money(entry.parameters.budget)}`
                  : "Проверьте допущения"}
              </span>
              <p>{entry.error ?? entry.conditions[0]}</p>
            </div>
            <button className="quiet-button" onClick={() => onSelect(entry.id)}>
              {entry.error ? "Исправить" : "Настроить"}
              <Icon name="arrow" size={18} />
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
