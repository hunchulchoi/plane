/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import { clampZoom, getFitZoom, MAX_ZOOM, MIN_ZOOM, stepZoom } from "./zoom";

describe("zoom helpers", () => {
  it("clamps to the allowed range", () => {
    expect(clampZoom(100)).toBe(MAX_ZOOM);
    expect(clampZoom(0)).toBe(MIN_ZOOM);
    expect(clampZoom(1.5)).toBe(1.5);
  });

  it("steps in and out symmetrically", () => {
    expect(stepZoom(stepZoom(1, "in"), "out")).toBeCloseTo(1);
    expect(stepZoom(MAX_ZOOM, "in")).toBe(MAX_ZOOM);
    expect(stepZoom(MIN_ZOOM, "out")).toBe(MIN_ZOOM);
  });

  it("fits by the tighter dimension", () => {
    expect(getFitZoom({ width: 2000, height: 500 }, 1000, 1000)).toBe(0.5);
    expect(getFitZoom({ width: 500, height: 2000 }, 1000, 1000)).toBe(0.5);
  });

  it("caps upscaling of small diagrams and ignores degenerate sizes", () => {
    expect(getFitZoom({ width: 100, height: 100 }, 1000, 1000)).toBe(2);
    expect(getFitZoom({ width: 0, height: 100 }, 1000, 1000)).toBe(1);
  });
});
