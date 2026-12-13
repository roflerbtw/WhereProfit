import { useEffect, useRef, useState } from "react";
export function useMedia(query: string) {
  const [matches, setMatches] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const media = matchMedia(query);
    const update = () => setMatches(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);
  return matches;
}
export function useNumber(target: number, enabled: boolean) {
  const [display, setDisplay] = useState(target);
  const previous = useRef(target);
  useEffect(() => {
    if (!enabled || previous.current === target) {
      previous.current = target;
      setDisplay(target);
      return;
    }
    const from = previous.current;
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min((now - start) / 650, 1);
      const next = Math.round(from + (target - from) * (1 - (1 - t) ** 3));
      previous.current = next;
      setDisplay(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, enabled]);
  return display;
}
