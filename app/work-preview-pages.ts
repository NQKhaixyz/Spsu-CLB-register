import { useEffect, useState, type RefObject } from "react";

export function useVisibleWorkPages(scroll: RefObject<HTMLDivElement | null>, count: number) {
  const [visible, setVisible] = useState<ReadonlySet<number>>(() => new Set());
  useEffect(() => {
    const root = scroll.current;
    if (!root || !count) return;
    const observer = new IntersectionObserver(entries => {
      setVisible(previous => {
        const next = new Set(previous);
        for (const entry of entries) {
          const page = Number(entry.target.getAttribute("data-work-page"));
          if (entry.isIntersecting) next.add(page);
          else next.delete(page);
        }
        return next;
      });
    }, { root, rootMargin: "520px 0px" });
    root.querySelectorAll("[data-work-page]").forEach(page => observer.observe(page));
    return () => observer.disconnect();
  }, [scroll, count]);
  return visible;
}
