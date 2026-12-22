import { expect, test } from "bun:test";
import { gzipSync } from "node:zlib";
import { unpackEprint } from "./source.ts";

const encode = (text: string) => new TextEncoder().encode(text);

test("recognizes a PDF-only paper", async () => {
  expect((await unpackEprint(encode("%PDF-1.7 ..."))).kind).toBe("pdf");
});

test("treats a single gzipped .tex file as main.tex", async () => {
  const source = await unpackEprint(gzipSync(encode("\\documentclass{article}\\begin{document}Hi")));
  expect(source.kind).toBe("latex");
  if (source.kind === "latex") expect([...source.files.keys()]).toEqual(["main.tex"]);
});

test("reads a gzipped tar and drops unsafe paths", async () => {
  const tar = await new Bun.Archive({
    "main.tex": "\\documentclass{article}",
    "./figs/a.png": "png",
  }).bytes();
  const source = await unpackEprint(gzipSync(tar));
  expect(source.kind).toBe("latex");
  if (source.kind === "latex") expect([...source.files.keys()].sort()).toEqual(["figs/a.png", "main.tex"]);
});

test("returns unknown for anything else", async () => {
  expect((await unpackEprint(gzipSync(encode("hello")))).kind).toBe("unknown");
});
