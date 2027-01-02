'use client';
import { useEffect } from 'react';

export function ScrollReveal() {
  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    if (reduce || typeof IntersectionObserver === 'undefined') return;

    const targets = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));
    const pending: HTMLElement[] = [];
    for (const el of targets) {
      // 既にビューポート内（またはそれより上）の要素は即表示。アニメーションさせない。
      if (el.getBoundingClientRect().top < window.innerHeight) {
        el.setAttribute('data-reveal-state', 'visible');
      } else {
        el.setAttribute('data-reveal-state', 'hidden');
        pending.push(el);
      }
    }
    if (pending.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.setAttribute('data-reveal-state', 'visible');
          observer.unobserve(entry.target);
        }
      },
      { threshold: 0.12 },
    );
    pending.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  return null;
}
