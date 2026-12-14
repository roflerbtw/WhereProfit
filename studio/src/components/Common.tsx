import { useCurrency } from "../currency.tsx";

import { useNumber } from "../motion.ts";
export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  const paths: Record<string, string> = {
    calendar:
      "M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2Zm2-2v4m10-4v4M3 10h18m-14 4h2m4 0h2",
    arrow: "M4 12h16m-6-6 6 6-6 6",
    sun: "M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1",
    moon: "M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10Z",
    check: "m5 12 4 4L19 6",
    info: "M12 11v6m0-10h.01",
    play: "m9 6 9 6-9 6Z",
    pause: "M8 5v14M16 5v14",
    back: "M19 12H5m6-6-6 6 6 6",
    edit: "m14 4 6 6M4 20l5-1L21 7l-4-4L5 15Z",
    reset: "M4 9a8 8 0 1 1 0 7m0-7V3m0 6h6",
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {(name === "sun" || name === "info") && (
        <circle cx="12" cy="12" r={name === "sun" ? 4 : 9} />
      )}
      <path d={paths[name] ?? paths.info} />
    </svg>
  );
}
export function MoneyNumber({
  value,
  motion,
  className = "",
}: {
  value: number;
  motion: boolean;
  className?: string;
}) {
  const { money } = useCurrency();
  const display = useNumber(value, motion);
  return (
    <strong className={`money-number ${className}`} data-value={value}>
      <span aria-hidden="true">{money(display)}</span>
      <span className="sr-only">{money(value)}</span>
    </strong>
  );
}
export function Brand({ onClick }: { onClick: () => void }) {
  return (
    <button
      className="brand"
      onClick={onClick}
      aria-label="Где прибыль? Путь денег"
    >
      <span className="brand-emblem" aria-hidden="true">
        <i />
      </span>
      <span>Где прибыль?</span>
    </button>
  );
}
