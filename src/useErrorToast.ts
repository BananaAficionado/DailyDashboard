import { useCallback, useEffect, useState } from "react";

const VISIBLE_MS = 5_500;
const FADE_MS = 600;

/** The latest error, shown briefly as a toast. `visible` turns false first so the toast can fade out. */
export function useErrorToast() {
  const [error, setError] = useState("");
  const [visible, setVisible] = useState(false);

  const report = useCallback((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)), []);
  const clear = useCallback(() => setError(""), []);

  useEffect(() => {
    setVisible(Boolean(error));
    if (!error) return;
    const hide = window.setTimeout(() => setVisible(false), VISIBLE_MS);
    const remove = window.setTimeout(clear, VISIBLE_MS + FADE_MS);
    return () => {
      window.clearTimeout(hide);
      window.clearTimeout(remove);
    };
  }, [error, clear]);

  return { error, visible, report, clear };
}
