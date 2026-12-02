"use client";

import { useEffect, useRef } from "react";
import { gsap, REDUCE } from "./gsap";

const CELL = 7; // CSS px per globe pixel, close to the hero headline's pixel grid
const TAU = Math.PI * 2;

const vertex = /* glsl */ `
void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

// A sphere shaded per square pixel with 4x4 ordered dither.
// Lit side is orange (day / long), dark side is white (night / short).
// Where they meet both fade out, leaving a dark seam: the equinox line.
const fragment = /* glsl */ `
uniform vec2 uRes;
uniform float uCell;
uniform vec3 uLight;
uniform vec3 uCursor;
uniform float uHover;
uniform float uSpin;
uniform float uFlash;
uniform vec3 uDay;
uniform vec3 uNight;
uniform vec3 uSeam;

const float BAYER[16] = float[16](0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);

float bayer(vec2 cell) {
  int i = int(mod(cell.x, 4.0)) + int(mod(cell.y, 4.0)) * 4;
  return (BAYER[i] + 0.5) / 16.0;
}

float gridLine(float v, float stepSize, float width) {
  return step(abs(fract(v / stepSize + 0.5) - 0.5), width);
}

void main() {
  vec2 cell = floor(gl_FragCoord.xy / uCell);
  vec2 inCell = fract(gl_FragCoord.xy / uCell);
  if (inCell.x > 0.8 || inCell.y > 0.8) discard; // gaps make square pixels

  vec2 p = ((cell + 0.5) * uCell - 0.5 * uRes) / (0.46 * min(uRes.x, uRes.y));
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  vec3 n = vec3(p, sqrt(1.0 - r2));

  vec3 light = normalize(mix(uLight, uCursor, uHover) + vec3(0.0, 0.0, 1e-4));
  float d = dot(n, light);

  // Spinning graticule on an axis tilted 23.4 degrees, like the earth's.
  float tilt = 0.4084;
  vec3 q = vec3(n.x * cos(tilt) - n.y * sin(tilt), n.x * sin(tilt) + n.y * cos(tilt), n.z);
  float lat = asin(clamp(q.y, -1.0, 1.0));
  float lon = atan(q.z, q.x) + uSpin;
  float grid = max(gridLine(lon, 0.5236, 0.05) * step(0.2, cos(lat)), gridLine(lat, 0.5236, 0.07));

  float level = abs(d) * (d > 0.0 ? 1.0 : 0.72);
  level += grid * 0.28 * smoothstep(0.0, 0.25, abs(d));
  level += 0.22 * pow(1.0 - n.z, 3.0);
  level += uFlash * 0.18;

  float threshold = bayer(cell);
  float seam = 1.0 - smoothstep(0.0, 0.07, abs(d));
  if (seam * uFlash > threshold) {
    gl_FragColor = vec4(uSeam, 1.0);
    return;
  }
  if (level < threshold) discard;
  gl_FragColor = vec4(d > 0.0 ? uDay : uNight, 1.0);
}
`;

function rgb(hex: number, THREE: typeof import("three")) {
  return new THREE.Vector3(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255);
}

/**
 * The equinox, drawn as a pixel globe. The sun sweeps around it: full day (orange),
 * the equinox split (half and half), full night (white), the other split, and back.
 * At each split the seam lights up. Moving the pointer over the hero moves the sun.
 */
export function EquinoxGlobe() {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let disposed = false;
    let cleanup = () => {};

    import("three").then((THREE) => {
      if (disposed) return;
      const reduce = window.matchMedia(REDUCE).matches;

      const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: "low-power" });
      renderer.setClearColor(0x000000, 0);
      el.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      const uniforms = {
        uRes: { value: new THREE.Vector2(1, 1) },
        uCell: { value: CELL },
        uLight: { value: new THREE.Vector3(0, 0, 1) },
        uCursor: { value: new THREE.Vector3(0, 0, 1) },
        uHover: { value: 0 },
        uSpin: { value: 0 },
        uFlash: { value: 0 },
        // Raw sRGB values: the shader writes them straight to the screen.
        uDay: { value: rgb(0xff571a, THREE) },
        uNight: { value: rgb(0xf8f8f8, THREE) },
        uSeam: { value: rgb(0xf9c425, THREE) },
      };
      const geometry = new THREE.PlaneGeometry(2, 2);
      const material = new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, uniforms });
      scene.add(new THREE.Mesh(geometry, material));

      // Sun angle: 0 = facing us (all day), PI/2 = equinox split, PI = behind (all night).
      const sun = { angle: reduce ? Math.PI / 2 : 0, flash: 0, hover: 0 };
      const render = () => {
        uniforms.uLight.value.set(Math.sin(sun.angle), 0, Math.cos(sun.angle));
        uniforms.uFlash.value = sun.flash;
        uniforms.uHover.value = sun.hover;
        renderer.render(scene, camera);
      };

      const resize = () => {
        const { width, height } = el.getBoundingClientRect();
        if (!width || !height) return;
        const pr = Math.min(window.devicePixelRatio, 2);
        renderer.setPixelRatio(pr);
        renderer.setSize(width, height, false);
        uniforms.uRes.value.set(width * pr, height * pr);
        uniforms.uCell.value = CELL * pr;
        render();
      };
      const ro = new ResizeObserver(resize);
      ro.observe(el);
      resize();

      if (reduce) {
        cleanup = () => {
          ro.disconnect();
          geometry.dispose();
          material.dispose();
          renderer.dispose();
          renderer.domElement.remove();
        };
        return;
      }

      const equinox = (to: number) =>
        gsap
          .timeline()
          .to(sun, { angle: to, duration: 2.6, ease: "power2.inOut" })
          .to(sun, { flash: 1, duration: 0.35, ease: "power2.out" }, "-=0.15")
          .to(sun, { flash: 0, duration: 1.1, ease: "power2.in" }, "+=0.5");
      const cycle = gsap
        .timeline({ repeat: -1 })
        .to({}, { duration: 1.2 })
        .add(equinox(Math.PI / 2))
        .to(sun, { angle: Math.PI, duration: 2.6, ease: "power2.inOut" })
        .to({}, { duration: 1.2 })
        .add(equinox((3 * Math.PI) / 2))
        .to(sun, { angle: TAU, duration: 2.6, ease: "power2.inOut" });

      // The pointer becomes the sun while it is over the hero.
      const section = el.closest("section") ?? el;
      const hoverTo = gsap.quickTo(sun, "hover", { duration: 0.6, ease: "power2.out" });
      const cursor = { x: 0, y: 0 };
      const xTo = gsap.quickTo(cursor, "x", { duration: 0.5, ease: "power3.out" });
      const yTo = gsap.quickTo(cursor, "y", { duration: 0.5, ease: "power3.out" });
      const onMove = (e: PointerEvent) => {
        if (e.pointerType !== "mouse") return;
        const r = el.getBoundingClientRect();
        xTo(gsap.utils.clamp(-1.6, 1.6, (e.clientX - (r.left + r.width / 2)) / (r.width / 2)));
        yTo(gsap.utils.clamp(-1.6, 1.6, (e.clientY - (r.top + r.height / 2)) / (r.height / 2)));
        hoverTo(1);
      };
      const onLeave = () => hoverTo(0);
      section.addEventListener("pointermove", onMove as EventListener);
      section.addEventListener("pointerleave", onLeave);

      const tick = (_t: number, dt: number) => {
        uniforms.uSpin.value += dt * 0.00012;
        uniforms.uCursor.value.set(cursor.x * 1.3, -cursor.y * 1.3, 0.55).normalize();
        render();
      };
      let running = false;
      const io = new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting && !running) {
          gsap.ticker.add(tick);
          cycle.resume();
          running = true;
        } else if (!entry.isIntersecting && running) {
          gsap.ticker.remove(tick);
          cycle.pause();
          running = false;
        }
      });
      io.observe(el);

      cleanup = () => {
        io.disconnect();
        ro.disconnect();
        gsap.ticker.remove(tick);
        cycle.kill();
        section.removeEventListener("pointermove", onMove as EventListener);
        section.removeEventListener("pointerleave", onLeave);
        geometry.dispose();
        material.dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };
    });

    return () => {
      disposed = true;
      cleanup();
    };
  }, []);

  return <div className="lp-globe" ref={host} role="img" aria-label="A pixel globe, half orange day and half white night, turning through the equinox" />;
}
