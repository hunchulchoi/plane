import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  getAllDocumentFormatsFromDocumentEditorBinaryData,
  getBinaryDataFromDocumentEditorHTMLString,
  mergeDocumentEditorHTMLIntoBinaryData,
} from "@plane/editor/server";

const toHTML = (binary: Uint8Array) => getAllDocumentFormatsFromDocumentEditorBinaryData(binary, true);
const text = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");

describe("mergeDocumentEditorHTMLIntoBinaryData", () => {
  const original = getBinaryDataFromDocumentEditorHTMLString("<p>first</p><p>second</p>", "Title");

  it("replaces the content and keeps the title", () => {
    const merged = toHTML(mergeDocumentEditorHTMLIntoBinaryData(original, "<p>first</p><p>changed</p><p>third</p>"));
    expect(text(merged.contentHTML)).toBe("|first|changed|third|");
    expect(merged.titleHTML).toBe("Title");
  });

  it("applies to a cached copy of the document without duplicating content", () => {
    const merged = mergeDocumentEditorHTMLIntoBinaryData(original, "<p>first</p><p>changed</p>");
    const cached = new Y.Doc();
    Y.applyUpdate(cached, original);
    Y.applyUpdate(cached, merged);
    expect(text(toHTML(Y.encodeStateAsUpdate(cached)).contentHTML)).toBe("|first|changed|");
  });

  it("empties the document for empty HTML", () => {
    expect(text(toHTML(mergeDocumentEditorHTMLIntoBinaryData(original, "")).contentHTML)).toBe("|");
  });
});
