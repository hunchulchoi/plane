/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 4;
const ZOOM_STEP = 1.25;

export type TSize = { width: number; height: number };

export const clampZoom = (zoom: number): number => Math.min(Math.max(zoom, MIN_ZOOM), MAX_ZOOM);

export const stepZoom = (zoom: number, direction: "in" | "out"): number =>
  clampZoom(direction === "in" ? zoom * ZOOM_STEP : zoom / ZOOM_STEP);

/** Zoom that fits `size` inside the available box, never upscaling past 2x for tiny diagrams. */
export const getFitZoom = (size: TSize, availableWidth: number, availableHeight: number): number => {
  if (size.width <= 0 || size.height <= 0 || availableWidth <= 0 || availableHeight <= 0) return 1;
  return clampZoom(Math.min(availableWidth / size.width, availableHeight / size.height, 2));
};

/** Natural size of a mermaid SVG, from its viewBox, falling back to its width/height attributes. */
export const getSvgSize = (svg: SVGSVGElement): TSize => {
  const viewBox = svg
    .getAttribute("viewBox")
    ?.trim()
    .split(/[\s,]+/)
    .map(Number);
  if (viewBox?.length === 4 && viewBox[2] > 0 && viewBox[3] > 0) {
    return { width: viewBox[2], height: viewBox[3] };
  }
  const width = parseFloat(svg.getAttribute("width") ?? "") || 800;
  const height = parseFloat(svg.getAttribute("height") ?? "") || 600;
  return { width, height };
};
