/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// Diagram declarations mermaid accepts as the first statement of a definition.
const MERMAID_DIAGRAM_KEYWORDS = [
  "flowchart",
  "graph",
  "sequenceDiagram",
  "classDiagram",
  "classDiagram-v2",
  "stateDiagram",
  "stateDiagram-v2",
  "erDiagram",
  "journey",
  "gantt",
  "pie",
  "quadrantChart",
  "requirementDiagram",
  "gitGraph",
  "C4Context",
  "C4Container",
  "C4Component",
  "C4Dynamic",
  "C4Deployment",
  "mindmap",
  "timeline",
  "zenuml",
  "sankey-beta",
  "sankey",
  "xychart-beta",
  "xychart",
  "block-beta",
  "block",
  "packet-beta",
  "packet",
  "kanban",
  "architecture-beta",
  "architecture",
  "radar-beta",
  "treemap-beta",
];

const MERMAID_FIRST_LINE = new RegExp(
  `^(?:${MERMAID_DIAGRAM_KEYWORDS.map((k) => k.replace(/[-]/g, "\\-")).join("|")})(?:\\s|:|$)`
);

/** Returns the first meaningful line, skipping blank lines, `%%` comments and YAML front matter. */
const getFirstStatement = (code: string): string | null => {
  const lines = code.split(/\r?\n/);
  let i = 0;
  while (i < lines.length && lines[i].trim() === "") i++;
  if (lines[i]?.trim() === "---") {
    i++;
    while (i < lines.length && lines[i].trim() !== "---") i++;
    i++;
  }
  for (; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line === "" || line.startsWith("%%")) continue;
    return line;
  }
  return null;
};

/**
 * Whether a code block holds a mermaid diagram: either it is explicitly tagged `mermaid`, or it is
 * untagged and its first statement is a mermaid diagram declaration (HTML written outside the
 * editor often drops the `language-mermaid` class). A block tagged with another language is never
 * treated as mermaid.
 */
export const isMermaidCodeBlock = (language: string | null | undefined, code: string): boolean => {
  const lang = language?.trim().toLowerCase();
  if (lang === "mermaid") return true;
  if (lang && lang !== "plaintext" && lang !== "text") return false;
  const first = getFirstStatement(code);
  return first !== null && MERMAID_FIRST_LINE.test(first);
};
