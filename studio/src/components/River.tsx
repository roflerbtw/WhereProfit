import { useCurrency } from "../currency.tsx";
import { useState } from "react";
import type { CSSProperties, PointerEvent } from "react";
import { flowGeometry } from "../geometry.ts";
import type { FinancialModel } from "../model.ts";
import { percentage } from "../model.ts";
import { useMedia } from "../motion.ts";
import { Icon } from "./Common.tsx";
const EXPLANATIONS = {
  variable:
    "Расходники, сдельная оплата и комиссии — всё, что связано с выполненными заказами.",
  overhead:
    "Постоянные и дополнительные расходы, включая уже заложенный бюджет эксперимента.",
  tax: "Налоги и взносы по указанным допущениям. Модель не определяет ваш налоговый режим.",
  profit:
    "Выручка за вычетом всех указанных расходов и налогов. Это не остаток денег на банковском счёте.",
};
const COLORS = {
  variable: ["#A7A4E8", "#637AA9"],
  overhead: ["#81B9CF", "#5D9FA5"],
  tax: ["#E0BE80", "#BD9656"],
  profit: ["#8BDEC9", "#50B1A1"],
};
export function River({
  model: m,
  motion,
}: {
  model: FinancialModel;
  motion: boolean;
}) {
  const { money } = useCurrency();
  const geometry = flowGeometry(m.report);
  const [hover, setHover] = useState<string | null>(null);
  const fine = useMedia("(pointer:fine)");
  function pointer(event: PointerEvent<HTMLElement>) {
    if (!motion || !fine) return;
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty(
      "--light-x",
      `${Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width) * 100))}%`,
    );
    event.currentTarget.style.setProperty(
      "--light-y",
      `${Math.max(0, Math.min(100, ((event.clientY - rect.top) / rect.height) * 100))}%`,
    );
  }
  const active = geometry.bands.find((band) => band.id === m.selected)!;
  return (
    <section
      className={`river-stage ${m.report.profitCents < 0 ? "has-deficit" : ""}`}
      aria-label="Движение денег"
      onPointerMove={pointer}
    >
      <div className="source-label">
        <span className="section-label">Входит в бизнес</span>
        <strong>{money(m.report.revenueCents)}</strong>
        <span>выручка за {m.base.periodDays} дней</span>
        {geometry.deficit > 0 && (
          <div className="deficit-source">
            <span>Нужен дополнительный источник</span>
            <strong>{money(geometry.deficit)}</strong>
            <small>Дефицит, не выручка</small>
          </div>
        )}
      </div>
      <div className="river-canvas">
        <svg
          viewBox="0 0 1000 720"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient
              id="source-fill"
              gradientUnits="userSpaceOnUse"
              x1="20"
              y1="220"
              x2="270"
              y2="400"
            >
              <stop stopColor="var(--source-start)" stopOpacity=".38" />
              <stop
                offset=".6"
                stopColor="var(--source-end)"
                stopOpacity=".85"
              />
              <stop
                offset="1"
                stopColor="var(--source-start)"
                stopOpacity=".6"
              />
            </linearGradient>
            <linearGradient
              id="gloss-fill"
              gradientUnits="userSpaceOnUse"
              x1="0"
              y1="220"
              x2="0"
              y2="400"
            >
              <stop stopColor="white" stopOpacity=".3" />
              <stop offset=".35" stopColor="white" stopOpacity="0" />
              <stop offset="1" stopColor="white" stopOpacity=".08" />
            </linearGradient>
            {geometry.bands.map((band) => (
              <linearGradient
                key={band.id}
                id={`band-${band.id}`}
                gradientUnits="userSpaceOnUse"
                x1="230"
                y1="250"
                x2="970"
                y2={band.targetY}
              >
                <stop stopColor={COLORS[band.id][0]} />
                <stop offset=".6" stopColor={COLORS[band.id][1]} />
                <stop offset="1" stopColor={COLORS[band.id][0]} />
              </linearGradient>
            ))}
          </defs>
          <g className="glass-ground">
            <path d="M120 405 650 130 960 360 425 600Z" />
            <path d="M180 445 685 182 920 358 410 622Z" />
            <path d="M260 450 700 222 855 342 416 570Z" />
          </g>
          {geometry.total > 0 && (
            <>
              <rect
                className="source-body"
                x="22"
                y={geometry.sourceY}
                width="225"
                height={geometry.revenueThickness}
                fill="url(#source-fill)"
                data-source-amount={m.report.revenueCents}
              />
              {geometry.deficit > 0 && (
                <rect
                  className="deficit-body"
                  x="22"
                  y={geometry.sourceY + geometry.revenueThickness}
                  width="225"
                  height={geometry.deficitThickness}
                  fill="var(--danger)"
                />
              )}
              <rect
                x="22"
                y={geometry.sourceY}
                width="225"
                height={geometry.span}
                fill="url(#gloss-fill)"
                pointerEvents="none"
              />
            </>
          )}
          {geometry.bands.map((band) => (
            <g
              key={band.id}
              className={`ribbon ${m.selected === band.id || hover === band.id ? "selected" : ""} ${band.amount === 0 ? "empty" : ""}`}
              data-flow={band.id}
              data-amount={band.amount}
              data-share={band.share}
              data-thickness={band.thickness}
              onPointerEnter={() => setHover(band.id)}
              onPointerLeave={() => setHover(null)}
              onClick={() => m.setSelected(band.id)}
            >
              <path
                className="ribbon-shadow"
                d={band.path}
                style={{ d: `path("${band.path}")` } as CSSProperties}
              />
              <path
                className="ribbon-main"
                d={band.path}
                fill={`url(#band-${band.id})`}
                style={{ d: `path("${band.path}")` } as CSSProperties}
              />
              <path
                className="ribbon-gloss"
                d={band.path}
                fill="url(#gloss-fill)"
                style={{ d: `path("${band.path}")` } as CSSProperties}
              />
            </g>
          ))}
          <g
            className="river-edge"
            pointerEvents="none"
            opacity={geometry.total > 0 ? 1 : 0}
          >
            <path d="M23 270H241" />
            <path d="M23 450H241" />
          </g>
        </svg>
        {geometry.total === 0 && (
          <div className="empty-flow">
            <Icon name="info" />
            <strong>Пока нет движения денег</strong>
            <span>Добавьте выручку или расходы в исходных цифрах.</span>
          </div>
        )}
        <div className="scene-caption">
          <span className="scene-dot" />
          Толщина лент пропорциональна суммам
        </div>
      </div>
      <div
        className="flow-destinations"
        role="group"
        aria-label="Статьи денежного потока"
      >
        {geometry.bands.map((band) => (
          <button
            type="button"
            className={`destination ${band.id}`}
            key={band.id}
            aria-pressed={m.selected === band.id}
            onClick={() => m.setSelected(band.id)}
            onPointerEnter={() => setHover(band.id)}
            onPointerLeave={() => setHover(null)}
          >
            <span className="destination-dot" />
            <span className="destination-name">{band.label}</span>
            <strong>{money(band.amount)}</strong>
            <span className="destination-share">
              {geometry.total === 0 ? "—" : percentage(band.share)}
            </span>
          </button>
        ))}
      </div>
      <div className="flow-details" aria-live="polite">
        <span className={`detail-dot ${m.selected}`} />
        <div>
          <h2>
            {active.label} <span>{money(active.amount)}</span>
          </h2>
          <p>{EXPLANATIONS[m.selected]}</p>
        </div>
        <span className="scale-note">
          100% = {money(geometry.total)}
          {geometry.deficit > 0 ? " · выручка + дефицит" : ""}
        </span>
      </div>
    </section>
  );
}
