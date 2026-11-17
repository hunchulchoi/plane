/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useRef, useState } from "react";

type MermaidApi = (typeof import("mermaid"))["default"];

let mermaidPromise: Promise<MermaidApi> | null = null;
// mermaid is large, so it is only fetched once a page actually contains a diagram.
const loadMermaid = (): Promise<MermaidApi> => {
  mermaidPromise ??= import("mermaid").then((m) => m.default);
  mermaidPromise.catch(() => {
    mermaidPromise = null;
  });
  return mermaidPromise;
};

let renderCounter = 0;
// mermaid keeps global config, so renders are serialized to stop one theme leaking into another.
let renderQueue: Promise<unknown> = Promise.resolve();

const isDarkTheme = () =>
  typeof document !== "undefined" && (document.documentElement.getAttribute("data-theme") ?? "").includes("dark");

const renderMermaid = (code: string, dark: boolean): Promise<string> => {
  const task = renderQueue.then(async () => {
    const mermaid = await loadMermaid();
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: dark ? "dark" : "default",
      fontFamily: "inherit",
    });
    const id = `plane-mermaid-${++renderCounter}`;
    try {
      const { svg } = await mermaid.render(id, code);
      return svg;
    } finally {
      // mermaid leaves its scratch container behind when parsing fails
      document.getElementById(id)?.remove();
      document.getElementById(`d${id}`)?.remove();
    }
  });
  renderQueue = task.catch(() => undefined);
  return task;
};

/** Tracks the app's light/dark theme, which Plane sets as `data-theme` on <html>. */
const useIsDarkTheme = () => {
  const [dark, setDark] = useState(isDarkTheme);
  useEffect(() => {
    const observer = new MutationObserver(() => setDark(isDarkTheme()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);
  return dark;
};

type Props = {
  code: string;
  onError?: (hasError: boolean) => void;
};

export function MermaidDiagram({ code, onError }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const dark = useIsDarkTheme();
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  useEffect(() => {
    let cancelled = false;
    // debounce so typing in the code view doesn't re-render on every keystroke
    const timer = setTimeout(() => {
      if (!code.trim()) {
        if (containerRef.current) containerRef.current.innerHTML = "";
        setError(null);
        setLoading(false);
        onErrorRef.current?.(false);
        return;
      }
      const run = async () => {
        try {
          const svg = await renderMermaid(code, dark);
          if (cancelled || !containerRef.current) return;
          // securityLevel "strict" sanitizes the SVG with DOMPurify before it is returned
          containerRef.current.innerHTML = svg;
          setError(null);
          onErrorRef.current?.(false);
        } catch (err: unknown) {
          if (cancelled) return;
          if (containerRef.current) containerRef.current.innerHTML = "";
          setError(err instanceof Error ? err.message : String(err));
          onErrorRef.current?.(true);
        } finally {
          if (!cancelled) setLoading(false);
        }
      };
      void run();
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [code, dark]);

  return (
    <div className="mermaid-diagram my-2 overflow-x-auto rounded-lg bg-layer-3 p-4" contentEditable={false}>
      {loading && !error && <div className="text-13 text-tertiary">Rendering diagram…</div>}
      <div ref={containerRef} className="flex justify-center [&_svg]:h-auto [&_svg]:max-w-full" />
      {error && (
        <div className="text-13 text-danger-primary">
          <div className="font-medium">Mermaid syntax error</div>
          <pre className="font-mono mt-1 text-12 whitespace-pre-wrap text-secondary">{error}</pre>
        </div>
      )}
    </div>
  );
}
