import { useCurrency } from "../currency.tsx";
import { useEffect, useId, useRef, useState } from "react";
import type { FinancialModel } from "../model.ts";

import {
  parseBackup,
  serializeSession,
  MAX_BACKUP_BYTES,
  hydrateRecord,
} from "../application/session.ts";
import {
  makePublicResult,
  publicHtml,
  shareFragment,
  PUBLIC_LABELS,
  publicState,
  publicChange,
  parsePublicFragment,
} from "../application/public-result.ts";
import type { PublicResult } from "../application/public-result.ts";
import { Icon } from "./Common.tsx";
export function downloadText(
  name: string,
  text: string,
  type = "application/json",
) {
  const url = URL.createObjectURL(
    new Blob([text], { type: type + ";charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export type ConfirmationRequest = {
  title: string;
  text: string;
  label: string;
  action: () => void;
};
export function Confirmation({
  request,
  onClose,
}: {
  request: ConfirmationRequest | null;
  onClose: () => void;
}) {
  const titleId = useId();
  const ref = useRef<HTMLDialogElement>(null),
    cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (request) {
      ref.current?.showModal();
      cancel.current?.focus();
    } else ref.current?.close();
  }, [request]);
  return (
    <dialog
      ref={ref}
      className="method-dialog confirmation-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Tab") return;
        const buttons =
          event.currentTarget.querySelectorAll<HTMLButtonElement>("button");
        const first = buttons[0],
          last = buttons[buttons.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }}
    >
      <div className="method-inner">
        <h2 id={titleId}>{request?.title}</h2>
        <p>{request?.text}</p>
        <div className="confirm-buttons">
          <button ref={cancel} className="secondary-button" onClick={onClose}>
            Отмена
          </button>
          <button
            className="primary-button"
            onClick={() => {
              const action = request?.action;
              onClose();
              action?.();
            }}
          >
            {request?.label}
          </button>
        </div>
      </div>
    </dialog>
  );
}
export function PublicCard({ result }: { result: PublicResult }) {
  return (
    <section className="public-card" aria-label="Обезличенный результат">
      <span className="section-label">Без денежных сумм и личных данных</span>
      <h2>{publicState(result)}</h2>
      <p>{publicChange(result)}</p>
      <dl>
        {PUBLIC_LABELS.map((label, i) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{result.shares[i]}%</dd>
            <div className="public-bar" aria-hidden="true">
              <i style={{ width: result.shares[i] + "%" }} />
            </div>
          </div>
        ))}
      </dl>
      <p className="secondary-copy">
        Доли округлены с шагом 5%. При убытке 100% включает выручку и дефицит.
        Карточка не содержит сумм, имён, заметок, дат и исходных показателей.
        Она не доказывает причинность и не гарантирует прибыль.
      </p>
    </section>
  );
}
export function SharedPage() {
  const [theme, setTheme] = useState<"dark" | "light">(() =>
    matchMedia("(prefers-color-scheme:dark)").matches ? "dark" : "light",
  );
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.screen = "public";
    document.documentElement.dataset.motion = "off";
    document.documentElement.style.colorScheme = theme;
  }, [theme]);
  let result: PublicResult | null = null,
    error = "";
  try {
    result = parsePublicFragment(location.hash);
  } catch (e) {
    error = e instanceof Error ? e.message : "Ссылка повреждена.";
  }
  return (
    <main className="main-view public-page">
      <div className="public-top">
        <strong>Где прибыль?</strong>
        <button
          className="secondary-button"
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
        >
          Сменить тему
        </button>
      </div>
      <h1>
        {result ? "Путь денег.\nБез личных цифр." : "Карточка недоступна"}
      </h1>
      {result ? (
        <PublicCard result={result} />
      ) : (
        <p role="alert" className="error-message">
          {error}
        </p>
      )}
      <button
        className="primary-button"
        onClick={() => {
          history.replaceState(null, "", location.pathname + location.search);
          location.reload();
        }}
      >
        Открыть инструмент
        <Icon name="arrow" />
      </button>
      <p className="secondary-copy">
        Публичная карточка не читает и не заменяет вашу личную сессию.
      </p>
    </main>
  );
}
export function DataTools({ model: m }: { model: FinancialModel }) {
  const [notice, setNotice] = useState(""),
    [request, setRequest] = useState<ConfirmationRequest | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const actual = m.actualComparison;
  const result = makePublicResult(
    actual?.actual ?? m.report,
    actual
      ? actual.baselineProfitDeltaCents
      : m.scenario === "baseline"
        ? null
        : m.delta,
  );
  const shareUrl =
    location.protocol === "http:" || location.protocol === "https:"
      ? location.origin + location.pathname + shareFragment(result)
      : null;
  const localHost = ["localhost", "127.0.0.1", "[::1]"].includes(
    location.hostname,
  );
  async function importFile(selected: File) {
    try {
      if (selected.size > MAX_BACKUP_BYTES)
        throw Error("Файл больше 2 МБ. Данные не изменены.");
      const next = parseBackup(await selected.text());
      setRequest({
        title: "Заменить текущую сессию?",
        text: `В копии ${next.history.length} завершённых экспериментов${next.active ? ", есть текущий план" : ""}. База, черновики, история и тема этого приложения будут заменены. Сначала экспортируйте текущую копию, если она нужна.`,
        label: "Заменить данные",
        action: () => m.persistence.replace(next),
      });
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Не удалось импортировать файл.",
      );
    }
  }
  return (
    <>
      <div className="transfer-layout">
        <section className="transfer-section">
          <h2>Ваша резервная копия</h2>
          <p>
            Все исходные цифры, гипотезы, эксперименты, история, черновики и
            выбранная тема. JSON-файл содержит конфиденциальные данные — храните
            его надёжно.
          </p>
          <div className="tool-actions">
            <button
              className="primary-button"
              onClick={() =>
                downloadText(
                  "WhereProfit-private-backup.json",
                  serializeSession(m.session),
                )
              }
            >
              Экспортировать все данные
            </button>
            <button
              className="secondary-button"
              onClick={() => file.current?.click()}
            >
              Импортировать JSON
            </button>
            <input
              ref={file}
              type="file"
              accept=".json,application/json"
              className="file-picker"
              aria-label="Файл резервной копии"
              onChange={(event) => {
                const selected = event.target.files?.[0];
                if (selected) void importFile(selected);
                event.target.value = "";
              }}
            />
          </div>
          <p className="secondary-copy">
            Импорт сначала проверяет формат и заново рассчитывает финансовые
            показатели. До подтверждения ваша сессия не меняется.
          </p>
        </section>
        <section className="transfer-section">
          <h2>Как хранятся данные</h2>
          <p>
            Автоматически, только в LocalStorage этого браузера и профиля, для
            текущего адреса. Данные не передаются на сервер. LocalStorage не
            является шифрованным хранилищем.
          </p>
          <p className="secondary-copy">
            Другой браузер, профиль, порт или путь file:// могут иметь отдельное
            сохранение. Для переноса используйте резервную копию. Очистка данных
            браузера удалит локальную сессию.
          </p>
          <div className="reset-explanation">
            <h3>Начать заново</h3>
            <p>Сброс удалит цифры, черновики, планы и историю только на этом адресе. Сначала скачайте резервную копию, если данные нужны.</p>
          </div>
          <div className="tool-actions">
            <button className="secondary-button" onClick={m.persistence.save}>
              Повторить сохранение
            </button>
            <button
              className="quiet-button danger-button"
              onClick={() =>
                setRequest({
                  title: "Удалить все данные приложения?",
                  text: "Будут удалены текущие цифры, черновики, планы, факты, история и тема на этом адресе браузера. Экспортированные файлы и данные других приложений останутся.",
                  label: "Да, удалить данные",
                  action: () => m.persistence.reset(),
                })
              }
            >
              Сбросить пользовательские данные
            </button>
          </div>
        </section>
        {m.persistence.status.kind === "blocked" && (
          <section className="transfer-section recovery-panel">
            <h2>Сохранение приостановлено</h2>
            <p>{m.persistence.status.message}</p>
            <div className="tool-actions">
              <button
                className="secondary-button"
                onClick={() => {
                  const raw = m.persistence.readRaw();
                  if (raw !== null)
                    downloadText("WhereProfit-original-storage.json", raw);
                  else setNotice("Сохранённая копия недоступна.");
                }}
              >
                Скачать исходное сохранение
              </button>
              <button
                className="secondary-button"
                onClick={() =>
                  setRequest({
                    title: "Загрузить сохранённую версию?",
                    text: "Текущая сессия в памяти будет заменена проверенной копией из браузера. Если копия повреждена, замены не будет.",
                    label: "Загрузить сохранённую",
                    action: () => {
                      const error = m.persistence.loadStored();
                      if (error) setNotice(error);
                    },
                  })
                }
              >
                Загрузить сохранённую версию
              </button>
              <button
                className="quiet-button"
                onClick={() =>
                  setRequest({
                    title: "Заменить сохранение текущими данными?",
                    text: "Исходная копия в браузере будет перезаписана. Скачайте её перед заменой, если она нужна для восстановления.",
                    label: "Перезаписать сохранение",
                    action: m.persistence.resume,
                  })
                }
              >
                Сохранить текущую версию поверх
              </button>
            </div>
          </section>
        )}
        <section className="transfer-section">
          <h2>Отчёт для себя</h2>
          <p>
            Исходная база, выбранный прогноз, факт, расходы, допущения и план.
            Отчёт содержит реальные суммы и личные заметки.
          </p>
          <button
            className="secondary-button"
            disabled={!m.hasBusiness}
            onClick={() => m.setScreen("print")}
          >
            Открыть отчёт для печати
          </button>
          <p className="secondary-copy">
            В окне печати браузера можно выбрать «Сохранить в PDF». Внешний
            сервис не используется.
          </p>
        </section>
      </div>
      {m.hasBusiness && (
        <section className="public-tools">
          <div>
            <span className="section-label">
              Для пересылки другому предпринимателю
            </span>
            <h2>Поделиться без личных цифр</h2>
            <p>
              Ниже — весь состав передаваемой карточки. Мы оставляем округлённые
              доли и направление изменения, убираем суммы и личные сведения.
            </p>
            <div className="tool-actions">
              <button
                className="primary-button"
                onClick={() =>
                  downloadText(
                    "WhereProfit-public-result.html",
                    publicHtml(result),
                    "text/html",
                  )
                }
              >
                Скачать обезличенную карточку
              </button>
              <button
                className="secondary-button"
                disabled={!shareUrl}
                onClick={async () => {
                  if (!shareUrl) return;
                  try {
                    await navigator.clipboard.writeText(shareUrl);
                    setNotice("Обезличенная ссылка скопирована.");
                  } catch {
                    setNotice(
                      "Не удалось скопировать. Выделите ссылку в поле ниже.",
                    );
                  }
                }}
              >
                Скопировать обезличенную ссылку
              </button>
            </div>
            {shareUrl && (
              <label className="share-link-label">
                Ссылка содержит только данные этой карточки
                <input
                  readOnly
                  value={shareUrl}
                  onFocus={(event) => event.target.select()}
                  aria-label="Обезличенная ссылка"
                />
              </label>
            )}
            <p className="secondary-copy">
              {!shareUrl
                ? "Из file:// доступна пересылка HTML-карточки. Ссылка станет доступна при HTTP/HTTPS-запуске."
                : localHost
                  ? "Это локальный адрес. Другому предпринимателю отправьте HTML-карточку; публичная ссылка станет доступной после публикации сайта."
                  : "Данные карточки находятся во фрагменте ссылки после # и не отправляются серверу при открытии."}
            </p>
            {!actual && m.error && (
              <p className="error-message">
                Выбранная гипотеза некорректна: карточка показывает исходную
                базу.
              </p>
            )}
          </div>
          <PublicCard result={result} />
        </section>
      )}
      {notice && (
        <p role="status" className="transfer-notice">
          {notice}
        </p>
      )}
      <Confirmation request={request} onClose={() => setRequest(null)} />
    </>
  );
}
export function ExperimentHistory({ model: m }: { model: FinancialModel }) {
  const { money } = useCurrency();
  const [request, setRequest] = useState<ConfirmationRequest | null>(null);
  return (
    <section className="history-section">
      <p className="secondary-copy">
        Завершённые эксперименты сохраняют свою исходную базу, условия и
        фактический результат. Демо помечено отдельно. Максимум — 100 записей;
        перед удалением можно экспортировать копию.
      </p>
      {!m.history.length ? (
        <div className="empty-history">
          <h2>Пока нет завершённых проверок</h2>
          <p>После внесения факта эксперимент автоматически появится здесь.</p>
          <button
            className="primary-button"
            disabled={!m.hasBusiness}
            onClick={() => m.setScreen("flow")}
          >
            Перейти к диагностике
          </button>
        </div>
      ) : (
        <ol className="history-list">
          {m.history.map((record) => {
            const e = hydrateRecord(record, false),
              a = record.actual!;
            return (
              <li key={record.runId} data-history-id={record.runId}>
                <header>
                  <div>
                    <span className="section-label">
                      {record.demo
                        ? "Демонстрационный эксперимент"
                        : "Ваш эксперимент"}{" "}
                      · {record.createdAt.slice(0, 10)} · {record.currency}
                    </span>
                    <h2>{e.label}</h2>
                  </div>
                  <span>{e.baseline.periodDays} дней</span>
                </header>
                <dl>
                  <div>
                    <dt>До</dt>
                    <dd>{money(e.baselineReport.profitCents, record.currency)}</dd>
                  </div>
                  <div>
                    <dt>Прогноз</dt>
                    <dd>{money(e.forecastReport.profitCents, record.currency)}</dd>
                  </div>
                  <div>
                    <dt>Факт</dt>
                    <dd>{money(valueProfit(a), record.currency)}</dd>
                  </div>
                </dl>
                <details>
                  <summary>Условия и заметки</summary>
                  <ul>
                    {e.conditions.map((c) => (
                      <li key={c}>{c}</li>
                    ))}
                  </ul>
                  {record.details.owner && (
                    <p>Ответственный: {record.details.owner}</p>
                  )}
                  {record.details.notes && (
                    <p className="history-notes">{record.details.notes}</p>
                  )}
                </details>
                <div className="tool-actions">
                  <button
                    className="secondary-button"
                    onClick={() =>
                      setRequest({
                        title: "Открыть эксперимент из истории?",
                        text: "Он заменит текущую рабочую базу и план. Завершённые результаты останутся в истории; незавершённый план сначала сохраните экспортом, если он нужен.",
                        label: "Открыть эксперимент",
                        action: () => m.openHistory(record.runId),
                      })
                    }
                  >
                    Открыть результат
                  </button>
                  <button
                    className="quiet-button danger-button"
                    onClick={() =>
                      setRequest({
                        title: "Удалить запись истории?",
                        text: "Запись будет удалена из браузера. Если это текущий эксперимент, его план и факт тоже будут очищены. Экспортированные копии не удаляются.",
                        label: "Удалить запись",
                        action: () => m.deleteHistory(record.runId),
                      })
                    }
                  >
                    Удалить из истории
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <Confirmation request={request} onClose={() => setRequest(null)} />
    </section>
  );
}
import { calculateFinancials } from "../../../src/domain/index.ts";
import type { BusinessInput } from "../../../src/domain/index.ts";
function valueProfit(input: BusinessInput) {
  const r = calculateFinancials(input);
  if (!r.ok)
    throw Error("Запись истории не прошла проверку финансовых данных.");
  return r.value.profitCents;
}
export function PrintReport({ model: m }: { model: FinancialModel }) {
  const { money, currency } = useCurrency();
  const e = m.experiment,
    base = m.baseReport,
    forecast =
      e?.forecastReport ??
      (m.scenario !== "baseline" && !m.error ? m.report : null),
    actual = m.actualComparison?.actual ?? null;
  const forecastInput =
    e?.forecast ?? m.scenarios.find((s) => s.id === m.scenario)?.input;
  const inputs = [m.base, forecastInput ?? null, m.actual],
    reports = [base, forecast, actual];
  const rows: Array<[string, (r: typeof base) => number]> = [
    ["Выручка", (r) => r.revenueCents],
    [
      "Выполнение услуг и комиссии",
      (r) => r.variableCostsCents + r.revenueFeesCents,
    ],
    ["Постоянные расходы", (r) => r.fixedCostsCents],
    ["Дополнительные расходы", (r) => r.additionalFixedCostsCents],
    ["Бюджеты экспериментов", (r) => r.experimentCostCents],
    ["Налоги и взносы", (r) => r.totalTaxCents],
    ["Все расходы и налоги", (r) => r.totalCostsCents],
    ["Прибыль", (r) => r.profitCents],
  ];
  return (
    <article className="print-report">
      <div className="print-actions">
        <button className="primary-button" onClick={() => window.print()}>
          Печать / Сохранить в PDF
        </button>
        <button
          className="secondary-button"
          onClick={() => m.setScreen("data")}
        >
          Вернуться к данным
        </button>
      </div>
      <header>
        <p>
          Где прибыль? · Конфиденциальный финансовый отчёт
          {m.demo ? " · Демо" : ""}
        </p>
        <h2>{e?.label ?? "Диагностика бизнеса"}</h2>
        <p>
          Период: {m.base.periodDays} дней.{" "}
          {e
            ? "Зафиксированный прогноз эксперимента."
            : forecast
              ? "Текущая гипотеза ещё не зафиксирована."
              : "Исходная база."}
        </p>
      </header>
      <table className="result-table">
        <caption>
          Все суммы — {currency}. Бюджеты уже включены в общие расходы.
        </caption>
        <thead>
          <tr>
            <th>Показатель</th>
            <th>До</th>
            <th>Прогноз</th>
            <th>Факт</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th>Выполненные заказы</th>
            {inputs.map((input, i) => (
              <td key={i}>{input?.orders ?? "—"}</td>
            ))}
          </tr>
          <tr>
            <th>Средний чек</th>
            {inputs.map((input, i) => (
              <td key={i}>{input ? money(input.averageCheckCents) : "—"}</td>
            ))}
          </tr>
          {rows.map(([name, get]) => (
            <tr key={name}>
              <th>{name}</th>
              {reports.map((r, i) => (
                <td key={i}>{r ? money(get(r)) : "—"}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <section>
        <h3>Условия расчёта</h3>
        <p>
          Исходные условия — налог с выручки: {m.base.tax.rateBps / 100}%;
          фиксированные платежи: {money(m.base.tax.fixedTaxCents)}. Комиссии:{" "}
          {m.base.revenueFeeBps / 100}% выручки. Это плановая модель, без НДС,
          льгот и законодательных порогов.
        </p>
        {e && (
          <ul>
            {e.conditions.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        )}
        <p>
          Возможная прибыль не гарантируется. Сравнение факта с прогнозом не
          доказывает причинную связь с экспериментом.
        </p>
      </section>
      {e && (
        <section>
          <h3>План и наблюдения</h3>
          <p>
            Ответственный: {m.planDetails.owner || "не указан"}. Дата начала:{" "}
            {m.planDetails.startDate || "не указана"}.
          </p>
          <p className="history-notes">
            {m.planDetails.notes || "Заметок пока нет."}
          </p>
        </section>
      )}
      <footer>
        Сформировано на устройстве. Документ содержит конфиденциальные данные.
        Для обезличенной пересылки используйте отдельную публичную карточку.
      </footer>
    </article>
  );
}
