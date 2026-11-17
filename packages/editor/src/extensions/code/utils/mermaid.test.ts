/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { describe, expect, it } from "vitest";
import { isMermaidCodeBlock } from "./mermaid";

describe("isMermaidCodeBlock", () => {
  it("accepts blocks explicitly tagged mermaid, whatever the content", () => {
    expect(isMermaidCodeBlock("mermaid", "")).toBe(true);
    expect(isMermaidCodeBlock("Mermaid", "not a diagram")).toBe(true);
  });

  it("detects untagged blocks by their diagram declaration", () => {
    expect(isMermaidCodeBlock(null, "sequenceDiagram\n  A->>B: hi")).toBe(true);
    expect(isMermaidCodeBlock(null, "flowchart TD\n  A --> B")).toBe(true);
    expect(isMermaidCodeBlock("plaintext", "graph LR\n  A --> B")).toBe(true);
    expect(isMermaidCodeBlock(undefined, "stateDiagram-v2\n  [*] --> A")).toBe(true);
    expect(isMermaidCodeBlock(null, 'pie title Pets\n  "Dogs" : 3')).toBe(true);
  });

  it("skips leading blank lines, comments and front matter", () => {
    expect(isMermaidCodeBlock(null, "\n\n%% comment\nerDiagram\n  A ||--o{ B : has")).toBe(true);
    expect(isMermaidCodeBlock(null, "---\ntitle: Login\n---\nsequenceDiagram\n  A->>B: hi")).toBe(true);
  });

  it("rejects ordinary code", () => {
    expect(isMermaidCodeBlock(null, "const graph = buildGraph();")).toBe(false);
    expect(isMermaidCodeBlock(null, "graphql query")).toBe(false);
    expect(isMermaidCodeBlock(null, "piece of text")).toBe(false);
    expect(isMermaidCodeBlock(null, "")).toBe(false);
    expect(isMermaidCodeBlock(null, "%% only a comment")).toBe(false);
  });

  it("never overrides another explicit language", () => {
    expect(isMermaidCodeBlock("python", "graph = {}")).toBe(false);
    expect(isMermaidCodeBlock("ts", "flowchart TD")).toBe(false);
  });
});
