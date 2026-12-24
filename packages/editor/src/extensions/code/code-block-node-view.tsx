/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { NodeViewWrapper, NodeViewContent } from "@tiptap/react";
import ts from "highlight.js/lib/languages/typescript";
import { common, createLowlight } from "lowlight";
import { CopyOutline, TickOutline } from "@makeplane/propel/icons";
import { useState } from "react";
// plane imports
import { cn } from "@plane/utils";
// ui
import { IconButton } from "@makeplane/propel/components/icon-button";
// types
import type { TCodeBlockAttributes } from "./types";
import { ECodeBlockAttributeNames } from "./types";
import { MermaidDiagram } from "./mermaid-diagram";
import { isMermaidCodeBlock } from "./utils/mermaid";

// we just have ts support for now
const lowlight = createLowlight(common);
lowlight.register("ts", ts);

type Props = {
  node: ProseMirrorNode;
};

export function CodeBlockComponent({ node }: Props) {
  const [copied, setCopied] = useState(false);
  // derived values
  const attrs = node.attrs as TCodeBlockAttributes;
  const isMermaid = isMermaidCodeBlock(attrs[ECodeBlockAttributeNames.LANGUAGE], node.textContent);
  const [showCode, setShowCode] = useState(false);
  const [hasDiagramError, setHasDiagramError] = useState(false);
  const codeVisible = !isMermaid || showCode || hasDiagramError;

  const copyToClipboard = async (e: React.MouseEvent<HTMLButtonElement, MouseEvent>) => {
    try {
      await navigator.clipboard.writeText(node.textContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 1000);
    } catch {
      setCopied(false);
    }
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <NodeViewWrapper key={attrs[ECodeBlockAttributeNames.ID]} className="code-block group/code relative">
      <div className="pointer-events-none absolute top-2 right-2 z-10 opacity-0 transition-opacity group-focus-within/code:pointer-events-auto group-focus-within/code:opacity-100 group-hover/code:pointer-events-auto group-hover/code:opacity-100">
        <IconButton
          aria-label={copied ? "Copied code" : "Copy code"}
          variant="secondary"
          size="lg"
          icon={copied ? <TickOutline className="text-success-primary" /> : <CopyOutline />}
          onClick={(e) => void copyToClipboard(e)}
        />
      </div>

      {isMermaid && (
        <button
          type="button"
          contentEditable={false}
          className="absolute top-2 right-12 z-10 hidden h-8 items-center rounded-md border border-subtle bg-layer-1 px-2 text-11 text-tertiary backdrop-blur-sm transition duration-150 ease-in-out group-hover/code:flex hover:text-primary"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setShowCode((prev) => !prev);
          }}
        >
          {showCode ? "Hide code" : "Show code"}
        </button>
      )}

      {isMermaid && <MermaidDiagram code={node.textContent} onError={setHasDiagramError} />}

      <pre className={cn("my-2 rounded-lg bg-layer-3 p-4 text-primary", { hidden: !codeVisible })}>
        <NodeViewContent<"code"> as="code" className="whitespace-pre-wrap" />
      </pre>
    </NodeViewWrapper>
  );
}
