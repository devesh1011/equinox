"use client";

import { gsap, MOTION, ScrollTrigger, SplitText, useGSAP } from "./gsap";

/**
 * Page-wide motion, driven by data attributes on server-rendered markup:
 * - [data-hero-title]  words rise in, staggered
 * - [data-hero-in]     hero blocks fade up after the title
 * - [data-reveal]      blocks fade, rise and un-blur as they scroll in
 * - .lp-scrub          words brighten as the heading scrolls through
 * - [data-ants]        dashed connectors flow
 * - [data-marquee]     track loops left
 * - [data-count]       numbers count up once
 * - [data-pixels]      squares flicker
 * - [data-roots] path  footer lines draw with scroll
 * Under reduced motion none of this runs and everything shows in its final state.
 */
export function Motion() {
  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add(MOTION, () => {
      const title = document.querySelector("[data-hero-title]");
      if (title) {
        const split = SplitText.create(title, { type: "words", wordsClass: "lp-word" });
        gsap
          .timeline({ delay: 0.1 })
          .from(split.words, { autoAlpha: 0, y: 16, duration: 0.6, stagger: 0.06, ease: "power3.out" })
          .from("[data-hero-in]", { autoAlpha: 0, y: 16, duration: 0.6, stagger: 0.08, ease: "power3.out" }, "-=0.35");
      }

      gsap.set("[data-reveal]", { autoAlpha: 0, y: 16, filter: "blur(8px)" });
      ScrollTrigger.batch("[data-reveal]", {
        start: "top 88%",
        once: true,
        onEnter: (els) =>
          gsap.to(els, { autoAlpha: 1, y: 0, filter: "blur(0px)", duration: 0.7, stagger: 0.08, ease: "power3.out" }),
      });

      gsap.utils.toArray<HTMLElement>(".lp-scrub").forEach((el) => {
        const split = SplitText.create(el, { type: "words" });
        gsap.fromTo(
          split.words,
          { color: "rgba(255,255,255,0.22)" },
          {
            color: "#ffffff",
            stagger: 0.1,
            ease: "none",
            scrollTrigger: { trigger: el, start: "top 85%", end: "top 45%", scrub: 0.6 },
          },
        );
      });

      gsap.to("[data-ants]", { strokeDashoffset: -12, duration: 0.9, repeat: -1, ease: "none" });

      gsap.utils.toArray<HTMLElement>("[data-marquee]").forEach((track) => {
        const loop = gsap.to(track, { xPercent: -50, duration: 40, repeat: -1, ease: "none" });
        ScrollTrigger.create({ trigger: track, onToggle: (s) => (s.isActive ? loop.resume() : loop.pause()) });
      });

      gsap.utils.toArray<HTMLElement>("[data-count]").forEach((el) => {
        const to = Number(el.dataset.count);
        const n = { v: 0 };
        el.textContent = "0";
        gsap.to(n, {
          v: to,
          duration: 1.2,
          ease: "power2.out",
          snap: { v: 1 },
          onUpdate: () => (el.textContent = String(n.v)),
          scrollTrigger: { trigger: el, start: "top 90%", once: true },
        });
      });

      gsap.utils.toArray<HTMLElement>("[data-pixels]").forEach((grid) => {
        const cells = gsap.utils.toArray<HTMLElement>("span:not(.lp-px-on)", grid);
        const flicker = gsap.to(cells, {
          opacity: () => gsap.utils.random([0, 0.25, 0.5, 0.85]),
          duration: 0.5,
          stagger: { each: 0.02, from: "random", repeat: -1, repeatDelay: 1.5, yoyo: true },
          ease: "steps(2)",
        });
        ScrollTrigger.create({ trigger: grid, onToggle: (s) => (s.isActive ? flicker.resume() : flicker.pause()) });
      });

      const roots = gsap.utils.toArray<SVGPathElement>("[data-roots] path");
      roots.forEach((p) => {
        if (p.hasAttribute("data-dotted")) return;
        const len = p.getTotalLength();
        gsap.set(p, { strokeDasharray: len, strokeDashoffset: len });
      });
      gsap.to(
        roots.filter((p) => !p.hasAttribute("data-dotted")),
        {
          strokeDashoffset: 0,
          ease: "none",
          stagger: { each: 0.01, from: "edges" },
          scrollTrigger: { trigger: "[data-roots]", start: "top 90%", end: "bottom 80%", scrub: 0.8 },
        },
      );
    });
    return () => mm.revert();
  });

  return null;
}
