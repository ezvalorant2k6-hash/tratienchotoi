"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

interface NumberTickerProps {
  value: number;
  durationMs?: number;
  formatValue?: (val: number) => string;
  className?: string;
}

/**
 * Hiệu ứng đếm số mượt kiểu Magic UI (dùng requestAnimationFrame để nhẹ và không cần thư viện animation nặng).
 */
export function NumberTicker({
  value,
  durationMs = 450,
  formatValue,
  className,
}: NumberTickerProps) {
  const [displayValue, setDisplayValue] = useState<number>(value);
  const previousRef = useRef<number>(value);

  useEffect(() => {
    const startVal = previousRef.current;
    const targetVal = value;
    if (startVal === targetVal) {
      setDisplayValue(targetVal);
      return;
    }

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced || durationMs <= 0) {
      previousRef.current = targetVal;
      setDisplayValue(targetVal);
      return;
    }

    let rafId = 0;
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / durationMs, 1);
      // Ease-out cubic giúp số chạy nhanh lúc đầu và dừng êm ở đích
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = Math.round(startVal + (targetVal - startVal) * eased);
      setDisplayValue(current);

      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        previousRef.current = targetVal;
        setDisplayValue(targetVal);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      previousRef.current = targetVal;
    };
  }, [value, durationMs]);

  const formatted = formatValue
    ? formatValue(displayValue)
    : displayValue.toLocaleString("vi-VN");

  return <span className={cn("tabular-nums", className)}>{formatted}</span>;
}
