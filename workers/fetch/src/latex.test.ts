import { describe, expect, test } from "bun:test";
import {
  commandArgs,
  extractFigures,
  findMainTex,
  flattenTex,
  graphicsPaths,
  normalizePath,
  resolveGraphic,
  stripComments,
} from "./latex.ts";

test("stripComments keeps escaped percent signs", () => {
  expect(stripComments("50\\% done % a comment\n% whole line\nnext")).toBe("50\\% done \n\nnext");
});

test("normalizePath rejects paths outside the archive", () => {
  expect(normalizePath("./figs/a.png")).toBe("figs/a.png");
  expect(normalizePath("figs/../a.png")).toBe("a.png");
  expect(normalizePath("../secret")).toBeNull();
  expect(normalizePath("/etc/passwd")).toBeNull();
});

describe("findMainTex", () => {
  const doc = "\\documentclass{article}\n\\begin{document}\nx\n\\end{document}";

  test("uses 00README.json when it names a top-level file", () => {
    const tex = new Map([["a.tex", doc], ["b.tex", doc]]);
    const readme = JSON.stringify({ sources: [{ filename: "b.tex", usage: "toplevel" }] });
    expect(findMainTex(tex, readme)).toBe("b.tex");
  });

  test("ignores commented-out \\documentclass and prefers common names", () => {
    const tex = new Map([
      ["sections/intro.tex", "% \\documentclass{article}\nIntro"],
      ["template.tex", `${doc}\n${"padding ".repeat(100)}`],
      ["ms.tex", doc],
    ]);
    expect(findMainTex(tex)).toBe("ms.tex");
  });

  test("returns null without any LaTeX document", () => {
    expect(findMainTex(new Map([["notes.tex", "just text"]]))).toBeNull();
  });
});

test("flattenTex inlines \\input from the main file's folder and skips commented ones", () => {
  const tex = new Map([
    ["paper/main.tex", "A\n\\input{sections/one}\n%\\input{sections/two}\n\\include{sections/three.tex}\nZ"],
    ["paper/sections/one.tex", "One \\input sections/nested"],
    ["paper/sections/nested.tex", "Nested"],
    ["paper/sections/two.tex", "Two"],
    ["paper/sections/three.tex", "Three"],
  ]);
  const flat = flattenTex("paper/main.tex", tex);
  expect(flat).toContain("One \nNested");
  expect(flat).toContain("Three");
  expect(flat).not.toContain("Two");
});

test("flattenTex survives a file that inputs itself", () => {
  const tex = new Map([["main.tex", "loop \\input{main}"]]);
  expect(flattenTex("main.tex", tex)).toBe("loop \\input{main}");
});

test("commandArgs skips optional arguments and handles nested braces", () => {
  const text = "\\caption[Short]{A {nested} caption with $x^{2}$}\\captionof{no}";
  expect(commandArgs(text, "caption")).toEqual(["A {nested} caption with $x^{2}$"]);
});

test("graphicsPaths", () => {
  expect(graphicsPaths("\\graphicspath{{figs/}{ ./img/ }}")).toEqual(["figs/", "./img/"]);
  expect(graphicsPaths("nothing here")).toEqual([]);
});

describe("extractFigures", () => {
  const text = stripComments(String.raw`
\begin{figure}[t]\includegraphics{before-document}\end{figure}
\begin{document}
\begin{figure}[t]
  \centering
  \includegraphics[width=0.5\linewidth]{Figures/arch}
  \caption{The architecture.\label{fig:arch}}
\end{figure}
% \begin{figure}
%   \includegraphics{commented}
%   \caption{Not a figure}
% \end{figure}
\begin{figure*}
  \begin{subfigure}{0.5\textwidth}\includegraphics{a}\caption{Panel A}\label{fig:a}\end{subfigure}
  \begin{subfigure}{0.5\textwidth}\includegraphics{b}\caption{Panel B}\end{subfigure}
  \caption{Both panels.}
  \label{fig:both}
\end{figure*}
\begin{figure}
  \begin{tikzpicture}\draw (0,0) -- (1,1);\end{tikzpicture}
  \caption{Drawn in TikZ.}
\end{figure}
\end{document}`);

  const figures = extractFigures(text);

  test("numbers figures like LaTeX does, ignoring comments and the preamble", () => {
    expect(figures.map((f) => f.number)).toEqual([1, 2, 3]);
  });

  test("reads caption, label and graphics", () => {
    expect(figures[0]).toEqual({
      number: 1,
      label: "fig:arch",
      caption: "The architecture.",
      graphics: ["Figures/arch"],
    });
  });

  test("uses the figure's own caption and label, not a subfigure's", () => {
    expect(figures[1]).toMatchObject({ label: "fig:both", caption: "Both panels.", graphics: ["a", "b"] });
  });

  test("keeps figures without images so numbering stays right", () => {
    expect(figures[2]).toMatchObject({ label: null, graphics: [] });
  });
});

test("resolveGraphic tries graphicspath folders, LaTeX's extensions and case", () => {
  const files = new Map(
    ["paper/Figures/Arch.PDF", "paper/img/plot.png", "paper/img/plot.eps"].map((f) => [f.toLowerCase(), f]),
  );
  expect(resolveGraphic("Figures/arch", "paper", [], files)).toBe("paper/Figures/Arch.PDF");
  expect(resolveGraphic("plot", "paper", ["img/"], files)).toBe("paper/img/plot.png");
  expect(resolveGraphic("{plot}.eps", "paper", ["img/"], files)).toBe("paper/img/plot.eps");
  expect(resolveGraphic("missing", "paper", ["img/"], files)).toBeNull();
  expect(resolveGraphic("../../etc/passwd", "paper", [], files)).toBeNull();
});

describe("extractFigures numbers by figure captions, like LaTeX", () => {
  const text = String.raw`\begin{document}
\begin{figure*}
  \begin{minipage}{.49\linewidth}
    \begin{algorithm}[H]\caption{SSM (S4)}\label{alg:s4}\end{algorithm}
  \end{minipage}
  \begin{minipage}{.49\linewidth}
    \begin{algorithm}[H]\caption{SSM (S6)}\label{alg:s6}\end{algorithm}
  \end{minipage}
\end{figure*}
\begin{figure}
  \begin{minipage}{.5\linewidth}
    \captionsetup{type=table}
    \caption{A table in a figure environment.}
    \begin{tabular}{ll} a & b \end{tabular}
    \label{tab:results}
  \end{minipage}
  \begin{minipage}{.5\linewidth}
    \includegraphics{plot}
    \caption{The plot next to it.}
    \label{fig:plot}
  \end{minipage}
\end{figure}
\begin{figure}
  \begin{minipage}{.5\linewidth}\includegraphics{left}\caption{Left figure.}\label{fig:left}\end{minipage}
  \begin{minipage}{.5\linewidth}\includegraphics{right}\caption{Right figure.}\label{fig:right}\end{minipage}
\end{figure}
\begin{figure}
  \begin{table}\caption{Nested table}\end{table}
  \centerline{\epsfig{file=old.eps,width=3in}}
  \captionof{figure}{An old-style figure.}
\end{figure}
\end{document}`;

  const figures = extractFigures(text);

  test("skips algorithm and table captions, splits side-by-side figures", () => {
    expect(figures).toEqual([
      { number: 1, label: "fig:plot", caption: "The plot next to it.", graphics: ["plot"] },
      { number: 2, label: "fig:left", caption: "Left figure.", graphics: ["left"] },
      { number: 3, label: "fig:right", caption: "Right figure.", graphics: ["right"] },
      { number: 4, label: null, caption: "An old-style figure.", graphics: ["old.eps"] },
    ]);
  });
});

test("findMainTex accepts LaTeX 2.09's \\documentstyle", () => {
  const tex = new Map([["old.tex", "\\documentstyle{article}\n\\begin{document}\nx\n\\end{document}"]]);
  expect(findMainTex(tex)).toBe("old.tex");
});
