"use client";

import React, { useEffect, useRef, useState } from "react";

interface CountUpProps {
  value: number;
  /** Decimal places to show; defaults to 1 if the value has a fraction, else 0. */
  decimals?: number;
  durationMs?: number;
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return true;
  return (
    document.documentElement.classList.contains("a11y-reduced-motion") ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Animates a number from its previous value to `value` with an ease-out curve.
 * Screen readers only ever get the settled number via the sr-only twin.
 */
export function CountUp({ value, decimals, durationMs = 1100 }: CountUpProps) {
  const places = decimals ?? (Number.isInteger(value) ? 0 : 1);
  // Start at 0 on both server and client (hydration-safe); the effect counts up.
  const [display, setDisplay] = useState(0);
  const fromRef = useRef(0);
  const currentRef = useRef(0);
  const frameRef = useRef<number | null>(null);

  useEffect(() => {
    if (prefersReducedMotion()) {
      setDisplay(value);
      fromRef.current = currentRef.current = value;
      return;
    }

    const from = fromRef.current;
    const start = performance.now();
    const ease = (t: number) => 1 - Math.pow(1 - t, 4);

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const next = from + (value - from) * ease(t);
      currentRef.current = next;
      setDisplay(next);
      if (t < 1) {
        frameRef.current = requestAnimationFrame(tick);
      } else {
        fromRef.current = value;
      }
    };

    frameRef.current = requestAnimationFrame(tick);
    return () => {
      // If interrupted mid-count, continue from where the number visibly is.
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      fromRef.current = currentRef.current;
    };
  }, [value, durationMs]);

  const text = display.toLocaleString("en-GB", {
    minimumFractionDigits: places,
    maximumFractionDigits: places,
  });

  return (
    <>
      <span aria-hidden="true">{text}</span>
      <span className="sr-only">
        {value.toLocaleString("en-GB", { maximumFractionDigits: places })}
      </span>
    </>
  );
}
