"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export function useTransientNotice(defaultDurationMs = 4200) {
  const [notice, setNotice] = useState("");
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearNotice = useCallback(() => {
    if (timeoutRef.current !== null) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    setNotice("");
  }, []);

  const showNotice = useCallback(
    (message: string, durationMs = defaultDurationMs) => {
      if (timeoutRef.current !== null) clearTimeout(timeoutRef.current);
      setNotice(message);
      timeoutRef.current = setTimeout(() => {
        timeoutRef.current = null;
        setNotice("");
      }, durationMs);
    },
    [defaultDurationMs],
  );

  useEffect(() => () => {
    if (timeoutRef.current !== null) clearTimeout(timeoutRef.current);
  }, []);

  return { notice, showNotice, clearNotice };
}
