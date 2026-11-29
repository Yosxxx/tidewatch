"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "./ui";

/**
 * A thin page scrollbar drawn over the content, so it takes no layout space:
 * just the bar (no track, no arrows). It shows while scrolling or when hovered
 * and can be dragged. Only used with a mouse/trackpad — touch devices keep
 * their native overlay scrollbar. The native page scrollbar is hidden in globals.css.
 */
export function ScrollThumb() {
  const [enabled, setEnabled] = useState(false);
  const [thumb, setThumb] = useState({ top: 0, height: 0, show: false });
  const [active, setActive] = useState(false); // scrolling, hovered or dragging
  const idle = useRef<ReturnType<typeof setTimeout>>(undefined);
  const drag = useRef<{ startY: number; startScroll: number } | null>(null);

  useEffect(() => {
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)");
    const update = () => setEnabled(fine.matches);
    update();
    fine.addEventListener("change", update);
    return () => fine.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const root = document.documentElement;
    const measure = () => {
      const view = window.innerHeight;
      const total = root.scrollHeight;
      if (total <= view + 1) return setThumb((t) => ({ ...t, show: false }));
      const height = Math.max(36, (view * view) / total);
      const top = (window.scrollY / (total - view)) * (view - height);
      setThumb({ top, height, show: true });
    };
    const onScroll = () => {
      measure();
      setActive(true);
      clearTimeout(idle.current);
      idle.current = setTimeout(() => !drag.current && setActive(false), 900);
    };
    measure();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", measure);
    const ro = new ResizeObserver(measure);
    ro.observe(document.body);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", measure);
      ro.disconnect();
      clearTimeout(idle.current);
    };
  }, [enabled]);

  if (!enabled || !thumb.show) return null;

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { startY: e.clientY, startScroll: window.scrollY };
    setActive(true);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const root = document.documentElement;
    const view = window.innerHeight;
    const ratio = (root.scrollHeight - view) / (view - thumb.height);
    window.scrollTo({ top: drag.current.startScroll + (e.clientY - drag.current.startY) * ratio });
  };
  const endDrag = () => {
    drag.current = null;
    clearTimeout(idle.current);
    idle.current = setTimeout(() => setActive(false), 900);
  };

  return (
    <div
      aria-hidden
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onPointerEnter={() => setActive(true)}
      onPointerLeave={() => !drag.current && endDrag()}
      className="group fixed right-0 z-[44] flex w-3 cursor-default justify-end px-[3px]"
      style={{ top: thumb.top, height: thumb.height }}
    >
      <div
        className={cn(
          "h-full rounded-full bg-white/25 transition-[opacity,width,background-color] duration-200 group-hover:w-2 group-hover:bg-white/40",
          drag.current ? "w-2 bg-white/45" : "w-1.5",
          active ? "opacity-100" : "opacity-0",
        )}
      />
    </div>
  );
}
