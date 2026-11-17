/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { AddOutline, CloseOutline, MinusOutline } from "@makeplane/propel/icons";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import ReactDOM from "react-dom";
// plane imports
import { cn } from "@plane/utils";
// local
import { clampZoom, getFitZoom, getSvgSize, MAX_ZOOM, MIN_ZOOM, stepZoom } from "./utils/zoom";

// space the modal chrome (padding, toolbar) takes from the viewport
const VIEWPORT_MARGIN_X = 96;
const VIEWPORT_MARGIN_Y = 160;

type Props = {
  svg: string;
  onClose: () => void;
};

function MermaidFullScreenModalWithoutPortal({ svg, onClose }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const svgHostRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [fitZoom, setFitZoom] = useState(1);
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Mount the SVG and size it from its viewBox so zooming changes layout size (and so scroll extents).
  useLayoutEffect(() => {
    const host = svgHostRef.current;
    if (!host) return;
    // securityLevel "strict" already sanitized this SVG when mermaid rendered it
    host.innerHTML = svg;
    const svgEl = host.querySelector("svg");
    if (!svgEl) return;
    const natural = getSvgSize(svgEl);
    svgEl.removeAttribute("height");
    svgEl.setAttribute("width", "100%");
    svgEl.style.maxWidth = "none";
    svgEl.style.height = "auto";
    setSize(natural);
    const fit = getFitZoom(natural, window.innerWidth - VIEWPORT_MARGIN_X, window.innerHeight - VIEWPORT_MARGIN_Y);
    setFitZoom(fit);
    setZoom(fit);
  }, [svg]);

  const changeZoom = useCallback((direction: "in" | "out") => setZoom((prev) => stepZoom(prev, direction)), []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "+" || e.key === "=") changeZoom("in");
      else if (e.key === "-") changeZoom("out");
      else if (e.key === "0") setZoom(fitZoom);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      setZoom((prev) => clampZoom(prev * (1 - e.deltaY * 0.01)));
    };
    const onMouseMove = (e: MouseEvent) => {
      const start = drag.current;
      const scroller = scrollRef.current;
      if (!start || !scroller) return;
      scroller.scrollLeft = start.left - (e.clientX - start.x);
      scroller.scrollTop = start.top - (e.clientY - start.y);
    };
    const onMouseUp = () => {
      drag.current = null;
      setIsDragging(false);
    };
    document.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose, changeZoom, fitZoom]);

  const handleMouseDown = (e: React.MouseEvent) => {
    const scroller = scrollRef.current;
    if (!scroller || e.button !== 0) return;
    if (e.target === scroller) {
      onClose();
      return;
    }
    e.preventDefault();
    drag.current = { x: e.clientX, y: e.clientY, left: scroller.scrollLeft, top: scroller.scrollTop };
    setIsDragging(true);
  };

  const buttonClass =
    "grid size-8 place-items-center text-white/60 transition-colors duration-200 hover:text-white disabled:text-white/30";

  return (
    <div
      className="fixed inset-0 z-50 size-full bg-black/85"
      role="dialog"
      aria-modal="true"
      aria-label="Fullscreen diagram viewer"
      contentEditable={false}
    >
      <div
        ref={scrollRef}
        role="presentation"
        onMouseDown={handleMouseDown}
        className={cn("flex size-full overflow-auto p-12 pb-24", {
          "cursor-grab": !isDragging,
          "cursor-grabbing": isDragging,
        })}
      >
        <div
          className="m-auto shrink-0 rounded-lg bg-surface-1 p-6"
          style={{ width: size ? size.width * zoom + 48 : undefined, maxWidth: "none" }}
        >
          <div ref={svgHostRef} className="pointer-events-none select-none" />
        </div>
      </div>
      <button
        type="button"
        onClick={onClose}
        className="absolute top-6 right-6 grid size-8 place-items-center"
        aria-label="Close diagram viewer"
      >
        <CloseOutline className="size-8 text-white/60 transition-colors hover:text-white" />
      </button>
      <div className="fixed bottom-8 left-1/2 flex -translate-x-1/2 items-center gap-1 divide-x divide-subtle-1 rounded-md border border-subtle-1 bg-black px-1 py-1">
        <div className="flex items-center">
          <button
            type="button"
            onClick={() => changeZoom("out")}
            className={buttonClass}
            disabled={zoom <= MIN_ZOOM}
            aria-label="Zoom out"
          >
            <MinusOutline className="size-4" />
          </button>
          <span className="w-14 text-center text-13 text-white">{Math.round(100 * zoom)}%</span>
          <button
            type="button"
            onClick={() => changeZoom("in")}
            className={buttonClass}
            disabled={zoom >= MAX_ZOOM}
            aria-label="Zoom in"
          >
            <AddOutline className="size-4" />
          </button>
        </div>
        <button
          type="button"
          onClick={() => setZoom(fitZoom)}
          className="h-8 px-2 text-13 text-white/60 hover:text-white"
        >
          Fit
        </button>
        <button type="button" onClick={() => setZoom(1)} className="h-8 px-2 text-13 text-white/60 hover:text-white">
          100%
        </button>
      </div>
    </div>
  );
}

export function MermaidFullScreenModal(props: Props) {
  const modal = <MermaidFullScreenModalWithoutPortal {...props} />;
  const portal = document.querySelector("#editor-portal") ?? document.body;
  return ReactDOM.createPortal(modal, portal);
}
