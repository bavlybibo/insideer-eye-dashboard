"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Local, CSP-safe adaptation of the animated dotted background supplied for the
 * login/signup redesign. It intentionally avoids loading Three.js from a CDN so
 * authentication never depends on a third-party script and does not add a large
 * WebGL bundle to normal platform navigation.
 */
export function ModernAuthBackdrop({ children }: { children: ReactNode }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvasNode = canvasRef.current;
    if (!canvasNode) return;
    const contextNode = canvasNode.getContext("2d", { alpha: true });
    if (!contextNode) return;

    const canvas: HTMLCanvasElement = canvasNode;
    const context: CanvasRenderingContext2D = contextNode;

    let frame = 0;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let lastPaint = 0;
    const cell = 24;
    const minimumFrameMs = 1000 / 30;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function hash(x: number, y: number) {
      const value = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      return value - Math.floor(value);
    }

    function draw(time: number) {
      frame = requestAnimationFrame(draw);
      if (document.hidden || time - lastPaint < minimumFrameMs) return;
      lastPaint = time;
      context.clearRect(0, 0, width, height);
      const columns = Math.ceil(width / cell) + 2;
      const rows = Math.ceil(height / cell) + 2;
      const t = time / 1000;
      const centerX = width * 0.52;
      const centerY = height * 0.5;
      const radius = Math.max(width, height) * 0.76;

      for (let row = -1; row < rows; row += 1) {
        for (let column = -1; column < columns; column += 1) {
          const x = column * cell + cell / 2;
          const y = row * cell + cell / 2;
          const random = hash(column, row);
          const distance = Math.hypot(x - centerX, y - centerY) / radius;
          const wave = (Math.sin(t * 0.7 + random * 8 + distance * 7) + 1) / 2;
          const edgeFade = Math.max(0, 1 - distance);
          const alpha = (0.035 + random * 0.11) * (0.4 + wave * 0.6) * edgeFade;
          if (alpha < 0.018) continue;
          const isAccent = random > 0.92;
          context.fillStyle = isAccent ? `rgba(74, 210, 220, ${Math.min(alpha * 2.5, 0.55)})` : `rgba(130, 165, 198, ${alpha})`;
          const size = isAccent ? 2.2 : 1.4;
          context.fillRect(x, y, size, size);
        }
      }

    }

    resize();
    window.addEventListener("resize", resize, { passive: true });
    if (reducedMotion.matches) {
      draw(1000);
      cancelAnimationFrame(frame);
      frame = 0;
    } else {
      frame = requestAnimationFrame(draw);
    }
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <div className="modern-auth-backdrop">
      <canvas aria-hidden="true" className="modern-auth-dot-canvas" ref={canvasRef} />
      <div aria-hidden="true" className="modern-auth-vignette" />
      <div aria-hidden="true" className="modern-auth-aurora" />
      <div className="modern-auth-content">{children}</div>
    </div>
  );
}
