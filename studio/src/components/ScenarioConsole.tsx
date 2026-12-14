import { useCurrency } from "../currency.tsx";
import { SCENARIOS, sliderValue } from "../model.ts";
import type { FinancialModel } from "../model.ts";
import { Icon } from "./Common.tsx";
export function ScenarioConsole({
  model: m,
  onCreatePlan,
}: {
  model: FinancialModel;
  onCreatePlan: () => void;
}) {
  const { money, deltaMoney, unit } = useCurrency();
  const selected = SCENARIOS.find((s) => s.id === m.scenario);
  const raw = selected ? m.values[selected.id] : "0";
  const numeric = selected ? sliderValue(selected.id, raw) : 0;
  const capacity =
    m.base.capacity === null
      ? 20
      : Math.max(m.base.capacity - m.base.orders, 0);
  const upper =
    selected?.id === "volume"
      ? Math.max(capacity, numeric, 1)
      : Math.max(selected?.max ?? 600, numeric);
  return (
    <aside className="scenario-console" aria-label="Управление сценарием">
      <div className="console-heading">
        <span className="section-label">Пульт возможностей</span>
        <h2>
          Одна гипотеза.
          <br /> Понятный эффект.
        </h2>
      </div>
      <div
        className="scenario-buttons"
        role="group"
        aria-label="Выбор гипотезы"
      >
        {SCENARIOS.map((s) => {
          const effect = m.scenarios.find((item) => item.id === s.id);
          return (
            <button
              type="button"
              key={s.id}
              aria-pressed={m.scenario === s.id}
              onClick={() => m.setScenario(s.id)}
            >
              <span>{s.name}</span>
              <small>
                {effect
                  ? deltaMoney(effect.profitDeltaCents)
                  : "Проверьте ввод"}
              </small>
              <Icon name="arrow" size={17} />
            </button>
          );
        })}
      </div>
      {selected && (
        <div className="console-adjustment">
          <label htmlFor="assumption">{selected.label}</label>
          <div className="assumption-value">
            <input
              id="assumption"
              name="assumption"
              inputMode={selected.id === "volume" ? "numeric" : "decimal"}
              value={raw}
              onChange={(event) => m.setValue(selected.id, event.target.value)}
              aria-invalid={Boolean(m.error)}
              aria-describedby="assumption-help"
              maxLength={14}
            />
            <span>{selected.unit === "₽" ? unit : selected.unit}</span>
          </div>
          <input
            className="assumption-range"
            type="range"
            min="0"
            max={upper}
            step={selected.id === "volume" ? 1 : 0.01}
            value={numeric}
            onChange={(event) => m.setValue(selected.id, event.target.value)}
            aria-label={selected.label + " — ползунок"}
          />
          <div className="range-ends">
            <span>0</span>
            <span>
              {new Intl.NumberFormat("ru-RU").format(upper)} {selected.unit === "₽" ? unit : selected.unit}
            </span>
          </div>
          {selected.id === "price" && (
            <label className="campaign-field">
              Возможная потеря заказов
              <span>
                <input
                  inputMode="numeric"
                  name="lostOrders"
                  value={m.values.lostOrders}
                  onChange={(event) =>
                    m.setValue("lostOrders", event.target.value)
                  }
                  maxLength={7}
                />{" "}
                шт.
              </span>
            </label>
          )}
          {
            <label className="campaign-field">
              Дополнительный бюджет теста
              <span>
                <input
                  inputMode="decimal"
                  name={
                    selected.id === "volume"
                      ? "campaign"
                      : selected.id === "price"
                        ? "priceBudget"
                        : "costBudget"
                  }
                  value={
                    m.values[
                      selected.id === "volume"
                        ? "campaign"
                        : selected.id === "price"
                          ? "priceBudget"
                          : "costBudget"
                    ]
                  }
                  onChange={(event) =>
                    m.setValue(
                      selected.id === "volume"
                        ? "campaign"
                        : selected.id === "price"
                          ? "priceBudget"
                          : "costBudget",
                      event.target.value,
                    )
                  }
                  maxLength={14}
                />{" "}
                {unit}
              </span>
            </label>
          }
          <p id="assumption-help">{selected.hint}</p>
        </div>
      )}
      {m.error && (
        <p
          id="plan-block-reason"
          className="error-message"
          role="alert"
          tabIndex={-1}
        >
          {m.error} Исправьте условия гипотезы выше — после этого можно
          составить план.
        </p>
      )}
      {selected && (
        <button
          className="primary-button create-plan-button"
          onClick={() => {
            if (m.error) {
              document.getElementById("plan-block-reason")?.focus();
              return;
            }
            onCreatePlan();
          }}
          aria-disabled={Boolean(m.error)}
          aria-describedby={m.error ? "plan-block-reason" : undefined}
        >
          {m.experiment
            ? "Заменить план этой гипотезой"
            : "Составить план проверки"}
          <Icon name="arrow" />
        </button>
      )}
      {selected && m.experiment && (
        <p className="console-footnote">
          Новый план заменит прежний прогноз и внесённый факт. Просмотр гипотез
          сам по себе их не меняет.
        </p>
      )}
      <button
        className="baseline-button"
        onClick={() => m.setScenario("baseline")}
      >
        <Icon name="back" size={16} /> Вернуться к исходному результату
      </button>
      <div className="console-baseline">
        <span>Исходная прибыль</span>
        <strong>{money(m.baseReport.profitCents)}</strong>
      </div>
      <p className="console-footnote">
        Сценарии независимы. Возможная прибавка не гарантирует реальный рост
        прибыли.
      </p>
    </aside>
  );
}
