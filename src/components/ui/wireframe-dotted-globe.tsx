"use client";

import * as d3 from "d3";
import { useEffect, useRef, useState } from "react";

import { DataState } from "@/components/ui/data-state";
import { cn } from "@/lib/utils";

interface RotatingEarthProps {
  width?: number;
  height?: number;
  className?: string;
}

type DotData = { lng: number; lat: number };
type LandFeatureCollection = {
  type: "FeatureCollection";
  features: Array<{ type: "Feature"; properties?: Record<string, unknown>; geometry: unknown }>;
};

export default function RotatingEarth({ width = 760, height = 520, className = "" }: RotatingEarthProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const context = canvas.getContext("2d");
    if (!context) return;

    let disposed = false;
    let landFeatures: LandFeatureCollection | null = null;
    let allDots: DotData[] = [];
    let pointerActive = false;
    let visible = true;
    let reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let rotation: [number, number, number] = [-24, -12, 0];
    let currentWidth = width;
    let currentHeight = height;
    let baseRadius = Math.min(width, height) / 2.45;

    const projection = d3.geoOrthographic();
    const path = d3.geoPath().projection(projection).context(context);
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

    const palette = () => {
      const dark = document.documentElement.classList.contains("dark");
      return dark
        ? { foreground: "#dfe9f6", muted: "#7f91a7", panel: "#07111e", primary: "#6b9ce6", cyan: "#43c1b4" }
        : { foreground: "#243248", muted: "#66758a", panel: "#f7f9fc", primary: "#2f6fc8", cyan: "#159fa8" };
    };

    const isVisible = (dot: DotData) => {
      const [lambda, phi] = projection.rotate();
      return d3.geoDistance([-lambda, -phi], [dot.lng, dot.lat]) <= Math.PI / 2;
    };

    const render = () => {
      context.clearRect(0, 0, currentWidth, currentHeight);
      const currentScale = projection.scale();
      const scaleFactor = currentScale / baseRadius;
      const { foreground, muted, panel, primary, cyan } = palette();
      const halo = context.createRadialGradient(currentWidth / 2, currentHeight / 2, currentScale * 0.15, currentWidth / 2, currentHeight / 2, currentScale * 1.14);
      halo.addColorStop(0, `${primary}20`);
      halo.addColorStop(0.72, `${cyan}0f`);
      halo.addColorStop(1, "transparent");
      context.fillStyle = halo;
      context.fillRect(0, 0, currentWidth, currentHeight);
      context.beginPath();
      context.arc(currentWidth / 2, currentHeight / 2, currentScale, 0, 2 * Math.PI);
      context.fillStyle = panel;
      context.fill();
      context.strokeStyle = `${foreground}88`;
      context.lineWidth = Math.max(1, 1.35 * scaleFactor);
      context.stroke();
      if (!landFeatures) return;
      context.beginPath();
      path(d3.geoGraticule10());
      context.strokeStyle = `${muted}45`;
      context.lineWidth = Math.max(0.55, 0.7 * scaleFactor);
      context.stroke();
      context.beginPath();
      for (const feature of landFeatures.features) path(feature as never);
      context.strokeStyle = `${foreground}95`;
      context.lineWidth = Math.max(0.65, 0.95 * scaleFactor);
      context.stroke();
      for (const dot of allDots) {
        if (!isVisible(dot)) continue;
        const projected = projection([dot.lng, dot.lat]);
        if (!projected) continue;
        const [x, y] = projected;
        if (x < 0 || x > currentWidth || y < 0 || y > currentHeight) continue;
        context.beginPath();
        context.arc(x, y, Math.max(0.7, 1.05 * scaleFactor), 0, 2 * Math.PI);
        context.fillStyle = `${cyan}b8`;
        context.fill();
      }
    };

    const resize = () => {
      const measuredWidth = Math.max(280, Math.min(width, container.clientWidth || width));
      const measuredHeight = Math.max(320, Math.min(height, Math.round(measuredWidth * 0.72), window.innerHeight - 160));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      currentWidth = measuredWidth;
      currentHeight = measuredHeight;
      baseRadius = Math.min(currentWidth, currentHeight) / 2.45;
      canvas.width = Math.floor(currentWidth * dpr);
      canvas.height = Math.floor(currentHeight * dpr);
      canvas.style.width = `${currentWidth}px`;
      canvas.style.height = `${currentHeight}px`;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      projection.scale(baseRadius).translate([currentWidth / 2, currentHeight / 2]).clipAngle(90).rotate(rotation);
      render();
    };

    const generateDots = (collection: LandFeatureCollection, dotSpacing = 16) => {
      const dots: DotData[] = [];
      const step = Math.max(0.7, dotSpacing * 0.08);
      for (let lng = -180; lng <= 180; lng += step) {
        for (let lat = -82; lat <= 82; lat += step) {
          if (d3.geoContains(collection as never, [lng, lat])) dots.push({ lng, lat });
        }
      }
      return dots;
    };

    const loadWorldData = async () => {
      try {
        setIsLoading(true);
        setError(null);
        const response = await fetch("/data/ne_110m_land.json", { cache: "force-cache" });
        if (!response.ok) throw new Error(`Land map request failed with ${response.status}`);
        landFeatures = (await response.json()) as LandFeatureCollection;
        allDots = generateDots(landFeatures);
        if (!disposed) { resize(); setIsLoading(false); }
      } catch (caught) {
        if (!disposed) { setError(caught instanceof Error ? caught.message : "Failed to load land map data"); setIsLoading(false); }
      }
    };

    const timer = d3.timer(() => {
      if (disposed || pointerActive || reduceMotion || !visible || document.visibilityState !== "visible") return;
      rotation = [rotation[0] + 0.085, rotation[1], 0];
      projection.rotate(rotation);
      render();
    });

    const handlePointerDown = (event: PointerEvent) => {
      pointerActive = true;
      canvas.setPointerCapture(event.pointerId);
      const startX = event.clientX;
      const startY = event.clientY;
      const startRotation: [number, number, number] = [...rotation];
      const handlePointerMove = (moveEvent: PointerEvent) => {
        rotation = [startRotation[0] + (moveEvent.clientX - startX) * 0.34, Math.max(-75, Math.min(75, startRotation[1] - (moveEvent.clientY - startY) * 0.34)), 0];
        projection.rotate(rotation);
        render();
      };
      const handlePointerUp = () => {
        pointerActive = false;
        canvas.removeEventListener("pointermove", handlePointerMove);
        canvas.removeEventListener("pointerup", handlePointerUp);
        canvas.removeEventListener("pointercancel", handlePointerUp);
      };
      canvas.addEventListener("pointermove", handlePointerMove);
      canvas.addEventListener("pointerup", handlePointerUp);
      canvas.addEventListener("pointercancel", handlePointerUp);
    };

    const zoom = (factor: number) => {
      projection.scale(Math.max(baseRadius * 0.72, Math.min(baseRadius * 1.38, projection.scale() * factor)));
      render();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "+", "=", "-", "_"].includes(event.key)) event.preventDefault();
      if (event.key === "ArrowLeft") rotation = [rotation[0] - 4, rotation[1], 0];
      else if (event.key === "ArrowRight") rotation = [rotation[0] + 4, rotation[1], 0];
      else if (event.key === "ArrowUp") rotation = [rotation[0], Math.min(75, rotation[1] + 4), 0];
      else if (event.key === "ArrowDown") rotation = [rotation[0], Math.max(-75, rotation[1] - 4), 0];
      else if (event.key === "+" || event.key === "=") return zoom(1.08);
      else if (event.key === "-" || event.key === "_") return zoom(0.92);
      else return;
      projection.rotate(rotation);
      render();
    };
    const handleMotionPreference = (event: MediaQueryListEvent) => { reduceMotion = event.matches; };
    const resizeObserver = new ResizeObserver(resize);
    const intersectionObserver = new IntersectionObserver(([entry]) => { visible = entry?.isIntersecting ?? true; }, { threshold: 0.05 });
    resizeObserver.observe(container);
    intersectionObserver.observe(container);
    motionQuery.addEventListener("change", handleMotionPreference);
    canvas.addEventListener("pointerdown", handlePointerDown);
    canvas.addEventListener("keydown", handleKeyDown);
    void loadWorldData();

    return () => {
      disposed = true;
      timer.stop();
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      motionQuery.removeEventListener("change", handleMotionPreference);
      canvas.removeEventListener("pointerdown", handlePointerDown);
      canvas.removeEventListener("keydown", handleKeyDown);
    };
  }, [height, width]);

  return (
    <div ref={containerRef} className={cn("relative isolate grid min-h-[320px] w-full place-items-center overflow-hidden rounded-2xl border border-border/70 bg-[radial-gradient(circle_at_50%_48%,color-mix(in_srgb,var(--domain-network)_10%,transparent),transparent_54%)]", className)}>
      <canvas
        ref={canvasRef}
        aria-describedby="globe-interaction-help"
        aria-label="Interactive geographic reference globe. Land dots are decorative geography, not endpoint locations."
        className="block max-w-full touch-pan-y focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        role="img"
        tabIndex={0}
      />
      {isLoading ? <div className="absolute inset-0 grid place-items-center bg-background/45 backdrop-blur-sm"><DataState compact presentation="overlay" state="loading" title="Loading geographic reference" /></div> : null}
      {error ? <div className="absolute inset-0 grid place-items-center bg-background/80 p-4"><DataState compact presentation="overlay" state="provider-unavailable" title="Geographic reference unavailable" description={error} /></div> : null}
      <div id="globe-interaction-help" className="pointer-events-none absolute bottom-3 left-3 rounded-lg border border-border/60 bg-background/75 px-2.5 py-1.5 text-xs text-muted-foreground backdrop-blur">
        Drag or arrow keys to rotate · +/- to zoom · animation respects reduced motion
      </div>
    </div>
  );
}
