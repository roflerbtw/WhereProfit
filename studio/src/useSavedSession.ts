import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  STORAGE_KEY,
  freshSession,
  parseBackup,
  serializeSession,
} from "./application/session.ts";
import type { Session, Theme } from "./application/session.ts";
export type SaveStatus = {
  kind: "empty" | "saved" | "saving" | "error" | "blocked";
  message: string;
};
function initialSession() {
  const theme: Theme = matchMedia("(prefers-color-scheme:dark)").matches
    ? "dark"
    : "light";
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
    return {
      session: raw !== null ? parseBackup(raw) : freshSession(theme),
      raw,
      blocked: false,
      status: {
        kind: raw !== null ? "saved" : "empty",
        message:
          raw !== null
            ? "Сессия восстановлена на этом устройстве"
            : "Данные хранятся только в этом браузере",
      } as SaveStatus,
    };
  } catch (error) {
    return {
      session: freshSession(theme),
      raw,
      blocked: raw !== null,
      status: {
        kind: raw !== null ? "blocked" : "error",
        message:
          raw !== null
            ? "Сохранение не загружено. Автосохранение приостановлено; исходная копия оставлена без изменений."
            : "Браузер не разрешает локальное сохранение. Можно продолжить и экспортировать копию.",
      } as SaveStatus,
    };
  }
}
export function useSavedSession() {
  const [initial] = useState(initialSession),
    [session, setSession] = useState(initial.session),
    [status, setStatus] = useState<SaveStatus>(initial.status);
  const current = useRef(session),
    expected = useRef(initial.raw),
    blocked = useRef(initial.blocked),
    dirty = useRef(false);
  current.current = session;
  const save = useCallback((force = false) => {
    if ((blocked.current && !force) || !dirty.current) return;
    try {
      const existing = localStorage.getItem(STORAGE_KEY);
      if (!force && existing !== expected.current) {
        blocked.current = true;
        setStatus({
          kind: "blocked",
          message:
            "Сохранение изменено в другой вкладке. Автосохранение приостановлено, чтобы не затереть изменения.",
        });
        return;
      }
      const raw = serializeSession(current.current);
      localStorage.setItem(STORAGE_KEY, raw);
      expected.current = raw;
      blocked.current = false;
      dirty.current = false;
      setStatus({ kind: "saved", message: "Сохранено в этом браузере" });
    } catch {
      setStatus({
        kind: "error",
        message:
          "Не удалось сохранить: доступ или место ограничены. Данные остаются в памяти — экспортируйте копию.",
      });
    }
  }, []);
  const update = useCallback((fn: (previous: Session) => Session) => {
    dirty.current = true;
    if (!blocked.current)
      setStatus({ kind: "saving", message: "Сохраняем изменения…" });
    setSession((previous) => {
      const next = fn(previous);
      current.current = next;
      return next;
    });
  }, []);
  useLayoutEffect(() => {
    save();
  }, [session, save]);
  useEffect(() => {
    const flush = () => save();
    const hidden = () => {
      if (document.visibilityState === "hidden") save();
    };
    const changed = (event: StorageEvent) => {
      if (
        (event.key === STORAGE_KEY || event.key === null) &&
        event.newValue !== expected.current
      ) {
        blocked.current = true;
        setStatus({
          kind: "blocked",
          message:
            "Данные изменились в другой вкладке. Выберите сохранённую или текущую версию в разделе данных.",
        });
      }
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("storage", changed);
    return () => {
      save();
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("storage", changed);
    };
  }, [save]);
  function replace(next: Session) {
    current.current = next;
    setSession(next);
    dirty.current = true;
    save(true);
  }
  function reset() {
    try {
      localStorage.removeItem(STORAGE_KEY);
      if (localStorage.getItem(STORAGE_KEY) !== null) throw Error();
      expected.current = null;
      blocked.current = false;
      dirty.current = false;
      const next = freshSession(
        matchMedia("(prefers-color-scheme:dark)").matches ? "dark" : "light",
      );
      current.current = next;
      setSession(next);
      setStatus({
        kind: "empty",
        message: "Данные этого приложения удалены из браузера",
      });
      return true;
    } catch {
      setStatus({
        kind: "error",
        message:
          "Браузер не позволил удалить сохранение. Нельзя подтвердить, что данные удалены.",
      });
      return false;
    }
  }
  function resume() {
    dirty.current = true;
    blocked.current = false;
    save(true);
  }
  function loadStored() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) throw Error("Сохранённая копия отсутствует.");
      const next = parseBackup(raw);
      expected.current = raw;
      blocked.current = false;
      dirty.current = false;
      current.current = next;
      setSession(next);
      setStatus({ kind: "saved", message: "Загружена сохранённая версия" });
      return null;
    } catch (error) {
      return error instanceof Error
        ? error.message
        : "Не удалось прочитать сохранение.";
    }
  }
  return {
    session,
    update,
    status,
    save: () => {
      dirty.current = true;
      save();
    },
    replace,
    reset,
    resume,
    loadStored,
    readRaw: () => {
      try {
        return localStorage.getItem(STORAGE_KEY);
      } catch {
        return null;
      }
    },
  };
}
