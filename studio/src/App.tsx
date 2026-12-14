import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useFinancialModel, money, deltaMoney } from "./model.ts";
import { useMedia } from "./motion.ts";
import { Brand, Icon, MoneyNumber } from "./components/Common.tsx";
import { River } from "./components/River.tsx";
import { ScenarioConsole } from "./components/ScenarioConsole.tsx";
import { Inputs } from "./components/Inputs.tsx";
import { Method } from "./components/Method.tsx";
import { Welcome } from "./components/Welcome.tsx";
import { QuickGuide, GUIDE_KEY, needsGuide } from "./components/QuickGuide.tsx";
import { Diagnosis, HypothesisComparison } from "./components/Diagnosis.tsx";
import { ExperimentPlan, ExperimentResult } from "./components/Experiment.tsx";
import type { GrowthId } from "./application/growth.ts";
import type { Screen } from "./application/session.ts";
import {
  DataTools,
  ExperimentHistory,
  PrintReport,
  SharedPage,
  Confirmation,
} from "./components/DataTools.tsx";
import type { ConfirmationRequest } from "./components/DataTools.tsx";
const HEADINGS: Record<Screen, [string, string]> = {
  data: [
    "Ваши данные.\nПод вашим контролем.",
    "Локальная копия, перенос, печать и обезличенная пересылка.",
  ],
  history: [
    "История\nпроверенных решений.",
    "Исходные условия, зафиксированный прогноз и фактический результат.",
  ],
  print: [
    "Отчёт\nдля вашего бизнеса.",
    "Печатная версия с исходными данными и допущениями.",
  ],
  start: [
    "Найдите, где\nостаётся прибыль.",
    "Диагностика бизнеса услуг: от цифр к решению, которое можно проверить.",
  ],
  inputs: [
    "Цифры, которые\nобъясняют бизнес.",
    "Один сопоставимый период. Все доходы, расходы и налоговые допущения.",
  ],
  flow: ["Следуйте\nза деньгами.", "От цифр к решениям. От решений к прибыли."],
  scenarios: [
    "Измените причину.\nУвидьте результат.",
    "Три независимые гипотезы на одной исходной базе.",
  ],
  experiment: [
    "От гипотезы\nк проверке.",
    "Конкретные шаги, условия и порог окупаемости изменения.",
  ],
  actual: [
    "Теперь\nреальные цифры.",
    "Полные фактические показатели за такой же период.",
  ],
  result: [
    "Сверьте ожидания\nс результатом.",
    "Исходная база, зафиксированный прогноз и фактическая прибыль.",
  ],
};
const STAGE_HELP: Partial<Record<Screen, string>> = {
  inputs:
    "Заполните показатели за один период и нажмите «Получить диагностику». Если затраты отсутствовали, введите 0; мощность можно оставить пустой.",
  flow: "Нажмите статью потока, чтобы прочитать пояснение. Затем перейдите к гипотезам: сравните, что стоит проверить первым.",
  scenarios:
    "Выберите гипотезу, задайте ожидаемое изменение и бюджет. Нажмите «Составить план проверки», чтобы зафиксировать условия.",
  experiment:
    "Укажите дату начала и выполняйте шаги плана. После окончания периода внесите реальные показатели; демо позволяет сразу открыть вымышленные факты.",
  actual:
    "Введите полные фактические показатели за тот же период. Отметьте подтверждение внизу формы и сравните с прогнозом.",
  result:
    "Сравните исходную прибыль, прогноз и факт. Решите, продолжать ли гипотезу; результат периода сам по себе не доказывает её влияние.",
  data: "Здесь можно скачать резервную копию, перенести её на другое устройство или удалить данные приложения с подтверждением.",
};
const NAV = [
  { id: "inputs", label: "Цифры" },
  { id: "flow", label: "Диагностика" },
  { id: "scenarios", label: "Гипотезы" },
  { id: "experiment", label: "Проверка" },
] as const;
export function App() {
  const [hash, setHash] = useState(() => location.hash);
  useEffect(() => {
    const changed = () => setHash(location.hash);
    window.addEventListener("hashchange", changed);
    return () => window.removeEventListener("hashchange", changed);
  }, []);
  return hash.startsWith("#share=") ? <SharedPage /> : <ProductApp />;
}
function ProductApp() {
  const model = useFinancialModel();
  const [guideOpen, setGuideOpen] = useState(needsGuide);
  const [utilityHint, setUtilityHint] = useState<string | null>(null);
  function closeGuide() {
    setGuideOpen(false);
    requestAnimationFrame(() =>
      document.getElementById("screen-title")?.focus({ preventScroll: true }),
    );
    try {
      localStorage.setItem(GUIDE_KEY, "seen");
    } catch {
      /* Guide remains optional when storage is unavailable. */
    }
  }
  const { screen, setScreen, theme, setTheme } = model;
  const [motionOn, setMotion] = useState(true),
    [message, setMessage] = useState<string | null>(null);
  const [replacement, setReplacement] = useState<ConfirmationRequest | null>(
    null,
  );
  function replaceWork(
    action: () => void,
    needsConfirmation = Boolean(model.experiment && !model.actual) ||
      (!model.demo && (model.hasBusiness || Boolean(model.drafts.baseline))),
  ) {
    if (!needsConfirmation) {
      action();
      return;
    }
    setReplacement({
      title: "Заменить текущую работу?",
      text: "Исходные цифры, черновик или незавершённый план могут быть заменены. Завершённые эксперименты останутся в истории. Если текущая работа нужна отдельно, сначала экспортируйте её в разделе данных.",
      label: "Продолжить замену",
      action,
    });
  }
  const reduced = useMedia("(prefers-reduced-motion:reduce)"),
    motion = motionOn && !reduced;
  const method = useRef<HTMLDialogElement>(null),
    activeTransition = useRef<ViewTransition | null>(null),
    priorScreen = useRef(screen);
  useEffect(() => {
    if (!motion) activeTransition.current?.skipTransition();
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.motion = motion ? "on" : "off";
    document.documentElement.dataset.screen = screen;
    document.documentElement.style.colorScheme = theme;
  }, [theme, motion, screen]);
  useEffect(() => {
    if (priorScreen.current !== screen) {
      document.getElementById("screen-title")?.focus();
      window.scrollTo({ top: 0, behavior: "instant" });
      priorScreen.current = screen;
    }
  }, [screen]);
  function navigate(next: Screen, change?: () => void) {
    const update = () => {
      change?.();
      if (next === "flow") model.setScenario("baseline");
      setMessage(null);
      setScreen(next);
    };
    if (motion && document.startViewTransition && next !== screen) {
      activeTransition.current?.skipTransition();
      const transition = document.startViewTransition(() => flushSync(update));
      activeTransition.current = transition;
      transition.finished
        .catch(() => {})
        .finally(() => {
          if (activeTransition.current === transition)
            activeTransition.current = null;
        });
    } else update();
  }
  function openScenarios() {
    navigate("scenarios", () => model.setScenario(model.bestIds[0] ?? "price"));
  }
  function createPlan() {
    if (model.scenario === "baseline") return;
    const id = model.scenario;
    replaceWork(
      () => {
        const result = model.createPlan(id);
        if (result.ok) navigate("experiment");
        else setMessage(result.issues[0]?.message ?? "Проверьте гипотезу.");
      },
      Boolean(model.experiment && !model.actual),
    );
  }
  function choose(id: GrowthId) {
    model.setScenario(id);
    setTimeout(() => document.getElementById("assumption")?.focus(), 0);
  }
  function openMethod() {
    const dialog = method.current;
    if (!dialog) return;
    dialog.showModal();
    document.getElementById("method-title")?.focus({ preventScroll: true });
    dialog.scrollTop = 0;
  }
  const title = HEADINGS[screen];
  const headerProfit =
    screen === "result"
      ? model.actualComparison?.actual.profitCents
      : model.report.profitCents;
  const currentNav = ["actual", "result"].includes(screen)
    ? "experiment"
    : screen;
  const journeyIndex =
    screen === "start"
      ? 0
      : screen === "inputs"
        ? 1
        : screen === "flow"
          ? 2
          : screen === "scenarios"
            ? 3
            : 4;
  const finance = screen === "flow" || screen === "scenarios";
  return (
    <>
      <a className="skip-link" href="#main">
        Перейти к содержимому
      </a>
      <header className="app-header">
        <Brand onClick={() => navigate(model.hasBusiness ? "flow" : "start")} />
        <nav aria-label="Разделы приложения">
          {NAV.map((item) => (
            <button
              type="button"
              key={item.id}
              aria-current={currentNav === item.id ? "page" : undefined}
              title={
                item.id === "experiment" && !model.experiment
                  ? "Сначала выберите гипотезу и составьте план"
                  : undefined
              }
              onClick={() => {
                if (item.id !== "inputs" && !model.hasBusiness) {
                  navigate("inputs");
                  setUtilityHint(
                    "Сначала заполните свои цифры и получите диагностику. Для знакомства можно открыть демо на стартовой странице.",
                  );
                } else if (item.id === "experiment" && !model.experiment) {
                  openScenarios();
                  setUtilityHint(
                    "Выберите гипотезу, задайте условия и нажмите «Составить план проверки».",
                  );
                } else navigate(item.id);
              }}
            >
              {item.label}
            </button>
          ))}
        </nav>
        <div className="header-tools">
          <button
            className="icon-button labelled-tool"
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            aria-label={
              theme === "dark"
                ? "Включить светлую тему"
                : "Включить тёмную тему"
            }
          >
            <Icon name={theme === "dark" ? "sun" : "moon"} />
            <span>Тема</span>
          </button>
          <button
            className="icon-button motion-button labelled-tool"
            title="Пауза только анимаций: расчёты и сохранение продолжаются"
            onClick={() => {
              if (!reduced) setMotion((previous) => !previous);
              setUtilityHint(
                reduced
                  ? "Анимации отключены настройками вашего устройства. Расчёты и сохранение продолжают работать."
                  : motion
                    ? "Анимации на паузе. Расчёты, ввод данных и сохранение продолжают работать."
                    : "Анимации включены. Они не влияют на финансовые расчёты.",
              );
            }}
            aria-label={
              reduced
                ? "Почему анимации отключены"
                : motion
                  ? "Остановить анимации"
                  : "Включить анимации"
            }
            aria-pressed={!motion}
          >
            <Icon name={motion ? "pause" : "play"} />
            <span>Анимации</span>
          </button>
          <button
            className="guide-trigger"
            aria-expanded={guideOpen}
            onClick={() => (guideOpen ? closeGuide() : setGuideOpen(true))}
          >
            Как пользоваться
          </button>
          <button className="method-trigger" onClick={openMethod}>
            Как считаем
            <Icon name="info" size={16} />
          </button>
        </div>
      </header>
      <main id="main" tabIndex={-1} className={`main-view view-${screen}`}>
        <div className="context-line">
          <span className="local-indicator">
            <i />
            Расчёты на вашем устройстве
          </span>
          <span>
            {model.demo ? "Демонстрация · вымышленные цифры" : "Бизнес услуг"}
            {model.hasBusiness && ` · ${model.base.periodDays} дней`}
          </span>
        </div>
        <div className="session-toolbar">
          <span
            role={
              model.persistence.status.kind === "blocked" ? "alert" : "status"
            }
            className={`save-status save-${model.persistence.status.kind}`}
          >
            {model.persistence.status.message}
          </span>
          <div>
            <button onClick={() => navigate("data")}>Данные и экспорт</button>
            <button
              onClick={() =>
                setReplacement({
                  title: "Удалить все данные приложения?",
                  text: "Будут удалены цифры, черновики, планы, факты, история и тема на этом адресе. Сначала экспортируйте копию в разделе данных, если она нужна. Другие приложения и скачанные файлы останутся.",
                  label: "Да, удалить данные",
                  action: () => model.persistence.reset(),
                })
              }
            >
              Сброс данных
            </button>
            <button onClick={() => navigate("history")}>
              История ({model.history.length})
            </button>
            {model.hasBusiness && (
              <button onClick={() => navigate("print")}>Печать / PDF</button>
            )}
          </div>
        </div>
        {!["start", "data", "history", "print"].includes(screen) && (
          <ol className="journey-steps" aria-label="Путь диагностики">
            {["Цифры", "Диагностика", "Гипотеза", "Проверка и факт"].map(
              (step, i) => (
                <li
                  key={step}
                  aria-current={journeyIndex === i + 1 ? "step" : undefined}
                  className={journeyIndex > i + 1 ? "done" : ""}
                >
                  <span>0{i + 1}</span>
                  {step}
                </li>
              ),
            )}
          </ol>
        )}
        <div className="screen-heading">
          <div>
            <span className="section-label">
              Найди точки роста своего бизнеса.
            </span>
            <h1 id="screen-title" tabIndex={-1}>
              {title[0].split("\n").map((line, i) => (
                <span key={line}>
                  {i > 0 && <br />}
                  {line}
                </span>
              ))}
            </h1>
            <p>{title[1]}</p>
          </div>
          {(finance || screen === "result") && (
            <div
              className={`hero-result ${(headerProfit ?? 0) < 0 ? "negative-result" : ""}`}
              aria-live="polite"
              aria-atomic="true"
            >
              <span>
                {screen === "result"
                  ? "Фактическая прибыль"
                  : model.error
                    ? "Сценарий требует уточнения"
                    : model.report.profitCents < 0
                      ? "Убыток за период"
                      : model.scenario === "baseline"
                        ? "Остаётся в бизнесе"
                        : "При выбранных условиях"}
              </span>
              {model.error && screen === "scenarios" ? (
                <strong className="invalid-result">Проверьте допущения</strong>
              ) : (
                <>
                  <MoneyNumber value={headerProfit ?? 0} motion={motion} />
                  <span className="result-context">
                    {screen === "result"
                      ? `${model.base.periodDays} дней наблюдения`
                      : model.scenario === "baseline"
                        ? `${money(model.report.revenueCents)} выручки`
                        : deltaMoney(model.delta) + " к исходной прибыли"}
                  </span>
                </>
              )}
            </div>
          )}
        </div>
        {utilityHint && (
          <p className="utility-hint" role="status">
            {utilityHint}
          </p>
        )}
        {guideOpen && screen !== "print" && <QuickGuide onClose={closeGuide} />}
        {STAGE_HELP[screen] && (
          <p className="stage-hint" role="note">
            {STAGE_HELP[screen]}
          </p>
        )}
        {model.demo && screen !== "start" && (
          <div className="demo-banner" role="note">
            <Icon name="info" size={18} />
            <span>
              Демо: вымышленная студия услуг. Можно пройти все этапы и открыть
              вымышленные факты. Свои данные начинают отдельную диагностику.
            </span>
            <button
              className="quiet-button"
              onClick={() =>
                replaceWork(() => navigate("inputs", model.startOwn))
              }
            >
              Ввести свои цифры
            </button>
          </div>
        )}
        {message && (
          <p role="alert" className="error-message">
            {message}
          </p>
        )}
        {screen === "start" && (
          <Welcome
            onStart={() => {
              closeGuide();
              replaceWork(() => navigate("inputs", model.startOwn));
            }}
            onDemo={() => {
              closeGuide();
              replaceWork(() => navigate("flow", model.reset));
            }}
          />
        )}
        {screen === "inputs" && (
          <Inputs
            key={JSON.stringify(model.base)}
            input={model.base}
            draft={model.drafts.baseline}
            onDraftChange={(draft) => model.setDraft("baseline", draft)}
            hasExperiment={Boolean(model.experiment)}
            onReset={() => replaceWork(() => navigate("flow", model.reset))}
            onApply={(input) =>
              replaceWork(() => navigate("flow", () => model.apply(input)))
            }
          />
        )}
        {finance && (
          <>
            <div
              className={`finance-workspace ${screen === "scenarios" ? "with-console" : ""}`}
            >
              <div className="scene-column">
                <River model={model} motion={motion} />
                {model.error && (
                  <p className="scene-error" role="status">
                    На схеме показана исходная база. Исправьте выбранную
                    гипотезу, чтобы увидеть её результат.
                  </p>
                )}
              </div>
              {screen === "scenarios" && (
                <ScenarioConsole model={model} onCreatePlan={createPlan} />
              )}
            </div>
            {screen === "flow" ? (
              <Diagnosis model={model} onNext={openScenarios} />
            ) : (
              <HypothesisComparison model={model} onSelect={choose} />
            )}
          </>
        )}
        {screen === "experiment" && model.experiment && (
          <ExperimentPlan
            model={model}
            onActual={() => navigate("actual")}
            onResult={() => navigate("result")}
            onDemoActual={() => {
              const result = model.demoActual();
              if (result?.ok) navigate("result");
              else
                setMessage(
                  result?.issues[0]?.message ??
                    "Не удалось сохранить результат.",
                );
            }}
          />
        )}
        {screen === "actual" && model.experiment && (
          <Inputs
            key={model.experiment.createdAt + (model.actual ? "edit" : "new")}
            input={model.actual ?? model.experiment.forecast}
            draft={model.drafts.actual}
            onDraftChange={(draft) => model.setDraft("actual", draft)}
            expectedPeriod={model.experiment.baseline.periodDays}
            mode="actual"
            emptyActual={!model.actual}
            onReset={() => navigate("experiment")}
            onApply={(input) => {
              const result = model.submitActual(input);
              if (result.ok) {
                navigate("result");
                return null;
              }
              return (
                result.issues[0]?.message ?? "Проверьте фактические данные."
              );
            }}
          />
        )}
        {screen === "result" && model.actualComparison && (
          <ExperimentResult
            model={model}
            onEdit={() => navigate("actual")}
            onPlan={() => navigate("experiment")}
          />
        )}
        {screen === "data" && <DataTools model={model} />}
        {screen === "history" && <ExperimentHistory model={model} />}
        {screen === "print" && <PrintReport model={model} />}
        <footer className="app-footer">
          <span>
            Где прибыль? <span>От цифр к решениям.</span>
          </span>
          <span>Без регистрации · локальное сохранение</span>
          <button onClick={openMethod}>
            Формулы и условия
            <Icon name="info" size={14} />
          </button>
        </footer>
      </main>
      <Method dialogRef={method} />
      <Confirmation
        request={replacement}
        onClose={() => setReplacement(null)}
      />
    </>
  );
}
