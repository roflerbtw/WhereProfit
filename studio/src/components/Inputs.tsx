import { useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  calculateFinancials,
  parseMoneyText,
  validateBusinessInput,
} from "../../../src/domain/index.ts";
import type { BusinessInput } from "../../../src/domain/types.ts";
import { Icon } from "./Common.tsx";
interface FieldDefinition {
  key: string;
  label: string;
  unit: string;
  hint: string;
  kind?: "count" | "rate";
  optional?: boolean;
}
const GROUPS = [
  {
    title: "Доход и загрузка",
    description: "Все показатели относятся к одному периоду.",
    fields: [
      {
        key: "periodDays",
        label: "Длительность периода",
        unit: "дней",
        hint: "От 1 до 366 дней",
        kind: "count",
      },
      {
        key: "orders",
        label: "Выполненные заказы",
        unit: "шт.",
        hint: "Завершённые посещения или услуги",
        kind: "count",
      },
      {
        key: "averageCheckCents",
        label: "Средний чек",
        unit: "₽",
        hint: "Средняя выручка с заказа",
      },
      {
        key: "capacity",
        label: "Максимум заказов за период",
        unit: "шт.",
        hint: "Можно оставить пустым, если мощность неизвестна",
        kind: "count",
        optional: true,
      },
    ],
  },
  {
    title: "Расходы бизнеса",
    description: "Одна и та же статья учитывается только один раз.",
    fields: [
      {
        key: "variableCostPerOrderCents",
        label: "Переменные расходы на заказ",
        unit: "₽",
        hint: "Расходники и сдельная оплата",
      },
      {
        key: "fixedCostsCents",
        label: "Постоянные расходы за период",
        unit: "₽",
        hint: "Аренда, оклады, сервисы",
      },
      {
        key: "additionalFixedCostsCents",
        label: "Дополнительные расходы",
        unit: "₽",
        hint: "Прочие расходы за весь период",
      },
      {
        key: "revenueFeeBps",
        label: "Комиссии от выручки",
        unit: "%",
        hint: "Например, эквайринг",
        kind: "rate",
      },
      {
        key: "experimentCostCents",
        label: "Бюджет экспериментов за период",
        unit: "₽",
        hint: "Все затраты на тесты за период, 0 — если их нет",
      },
    ],
  },
  {
    title: "Налоговые допущения",
    description:
      "Процентный налог считается с выручки по введённой ставке. Фиксированные платежи учитываются отдельно.",
    fields: [
      {
        key: "taxRate",
        label: "Ставка налога",
        unit: "%",
        hint: "Вы задаёте ставку сами; от 0 до 100%",
        kind: "rate",
      },
      {
        key: "fixedTax",
        label: "Фиксированные налоги и взносы",
        unit: "₽",
        hint: "За тот же период, не учтённые в расходах",
      },
    ],
  },
] as Array<{ title: string; description: string; fields: FieldDefinition[] }>;
function initialValues(input: BusinessInput): Record<string, string> {
  return {
    periodDays: String(input.periodDays),
    orders: String(input.orders),
    capacity: input.capacity === null ? "" : String(input.capacity),
    averageCheckCents: String(input.averageCheckCents / 100),
    variableCostPerOrderCents: String(input.variableCostPerOrderCents / 100),
    fixedCostsCents: String(input.fixedCostsCents / 100),
    additionalFixedCostsCents: String(input.additionalFixedCostsCents / 100),
    revenueFeeBps: String(input.revenueFeeBps / 100),
    experimentCostCents: String(input.experimentCostCents / 100),
    taxRate: String(input.tax.rateBps / 100),
    fixedTax: String(input.tax.fixedTaxCents / 100),
  };
}
export function Inputs({
  input,
  onApply,
  onReset,
  mode = "baseline",
  expectedPeriod,
  hasExperiment = false,
  emptyActual = false,
  draft,
  onDraftChange,
}: {
  input: BusinessInput;
  onApply: (input: BusinessInput) => void | string | null;
  onReset: () => void;
  mode?: "baseline" | "actual";
  expectedPeriod?: number;
  hasExperiment?: boolean;
  emptyActual?: boolean;
  draft?: Record<string, string> | null;
  onDraftChange?: (values: Record<string, string>) => void;
}) {
  const [localValues, setLocalValues] = useState(() => {
    const initial = initialValues(input);
    return mode === "actual" && emptyActual
      ? Object.fromEntries(
          Object.keys(initial).map((key) => [
            key,
            key === "periodDays"
              ? (initial.periodDays ?? String(input.periodDays))
              : "",
          ]),
        )
      : initial;
  });
  const values = draft ?? localValues;
  function setValues(next: Record<string, string>) {
    if (onDraftChange) onDraftChange(next);
    else setLocalValues(next);
  }
  const [confirmed, setConfirmed] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summary = useRef<HTMLDivElement>(null);
  function submit(event: FormEvent) {
    event.preventDefault();
    const issues: Record<string, string> = {};
    const amount = (key: string) => {
      const parsed = parseMoneyText(values[key]);
      if (!parsed.ok) {
        issues[key] = parsed.issues[0]?.message ?? "Проверьте сумму";
        return 0;
      }
      return parsed.value;
    };
    const count = (key: string, optional = false) => {
      const text = (values[key] ?? "").trim();
      if (optional && text === "") return null;
      if (!/^\d+$/.test(text)) {
        issues[key] = "Укажите целое неотрицательное число.";
        return 0;
      }
      return Number(text);
    };
    const raw = {
      periodDays: count("periodDays"),
      orders: count("orders"),
      capacity: count("capacity", true),
      averageCheckCents: amount("averageCheckCents"),
      variableCostPerOrderCents: amount("variableCostPerOrderCents"),
      fixedCostsCents: amount("fixedCostsCents"),
      additionalFixedCostsCents: amount("additionalFixedCostsCents"),
      revenueFeeBps: amount("revenueFeeBps"),
      experimentCostCents: amount("experimentCostCents"),
      tax: {
        base: "revenue",
        rateBps: amount("taxRate"),
        minimumRevenueRateBps: 0,
        fixedTaxCents: amount("fixedTax"),
      },
    };
    const validated = validateBusinessInput(raw);
    if (expectedPeriod !== undefined && raw.periodDays !== expectedPeriod)
      issues.periodDays = `Нужен тот же период: ${expectedPeriod} дней.`;
    if (mode === "actual" && !confirmed)
      issues.form =
        "Подтвердите, что внесены полные фактические показатели периода.";
    if (!validated.ok)
      for (const issue of validated.issues) {
        const key =
          issue.path === "tax.rateBps"
            ? "taxRate"
            : issue.path === "tax.fixedTaxCents"
              ? "fixedTax"
              : issue.path;
        issues[key] =
          issue.code === "range" && /Bps$/.test(issue.path)
            ? "Укажите ставку от 0 до 100%."
            : issue.message;
      }
    if (validated.ok) {
      const report = calculateFinancials(validated.value);
      if (!report.ok)
        issues.form =
          report.issues[0]?.message ?? "Значения превышают точный диапазон.";
    }
    if (Object.keys(issues).length) {
      setErrors(issues);
      setTimeout(() => summary.current?.focus(), 0);
      return;
    }
    if (validated.ok) {
      const error = onApply(validated.value);
      if (error) {
        setErrors({ form: error });
        setTimeout(() => summary.current?.focus(), 0);
      }
    }
  }
  return (
    <form className="inputs-form" onSubmit={submit} noValidate>
      {mode === "actual" && (
        <p className="form-introduction">
          Введите полные фактические суммы за {expectedPeriod} дней — не только
          прибавку. Учтите весь бюджет эксперимента и остальные расходы за этот
          период.
        </p>
      )}
      {mode === "baseline" && hasExperiment && (
        <p className="form-introduction">
          Применение новой базы сбросит текущий план и фактический результат:
          они рассчитаны от прежних цифр.
        </p>
      )}
      {Object.keys(errors).length > 0 && (
        <div className="form-errors" role="alert" ref={summary} tabIndex={-1}>
          <strong>Проверьте введённые данные</strong>
          <p>
            {errors.form ??
              "Ошибки отмечены рядом с полями. Введённые значения сохранены в форме."}
          </p>
        </div>
      )}
      <div className="input-groups">
        {GROUPS.map((group) => (
          <section className="input-group" key={group.title}>
            <div className="input-group-heading">
              <h2>{group.title}</h2>
              <p>{group.description}</p>
            </div>
            <div className="field-grid">
              {group.fields.map((field) => (
                <label className="field" key={field.key}>
                  <span>{field.label}</span>
                  <span className="field-input">
                    <input
                      name={field.key}
                      aria-label={field.label}
                      value={values[field.key] ?? ""}
                      onChange={(event) =>
                        setValues({
                          ...values,
                          [field.key]: event.target.value,
                        })
                      }
                      inputMode={field.kind === "count" ? "numeric" : "decimal"}
                      maxLength={24}
                      readOnly={mode === "actual" && field.key === "periodDays"}
                      enterKeyHint="next"
                      autoComplete="off"
                      aria-invalid={Boolean(errors[field.key])}
                      aria-describedby={`${field.key}-help`}
                    />
                    <span>{field.unit}</span>
                  </span>
                  <span
                    id={`${field.key}-help`}
                    className={errors[field.key] ? "field-error" : "field-hint"}
                  >
                    {errors[field.key] ?? field.hint}
                  </span>
                </label>
              ))}
            </div>
          </section>
        ))}
      </div>
      <aside className="input-context">
        <span className="section-label">Цифры за движением</span>
        <h2>
          {mode === "actual" ? (
            "Что получилось на деле?"
          ) : (
            <>
              Ясность начинается
              <br /> с полной картины.
            </>
          )}
        </h2>
        <p>
          {mode === "actual"
            ? "Не переносите в факт ожидаемые значения: возьмите цифры из своего учёта. Если затраты отсутствовали, введите 0."
            : "Заполните показатели и посмотрите, как перестраивается поток. Цифры и черновики автоматически сохраняются в этом браузере."}
        </p>
        <div className="input-caution">
          <Icon name="info" />
          <p>
            НДС, льготы, вычеты и годовые пороги не моделируются. Это плановая
            оценка, а не бухгалтерский расчёт.
          </p>
        </div>
        <button type="button" className="quiet-button" onClick={onReset}>
          <Icon name="reset" size={17} />{" "}
          {mode === "actual"
            ? "Вернуться к плану"
            : "Открыть демо вместо своих цифр"}
        </button>
      </aside>
      <div className="form-actions">
        {mode === "actual" ? (
          <label className="confirmation">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(event) => setConfirmed(event.target.checked)}
            />
            Я проверил полные фактические показатели периода.
          </label>
        ) : (
          <p>
            Допущения сценариев начнутся с нуля. Налог считается с выручки; 0%
            отключает процентную часть.
          </p>
        )}
        <button className="primary-button" type="submit">
          {mode === "actual" ? "Сравнить с прогнозом" : "Получить диагностику"}{" "}
          <Icon name="arrow" />
        </button>
      </div>
    </form>
  );
}
