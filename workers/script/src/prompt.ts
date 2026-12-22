import type { Figure, PaperMetadata } from "@ps/shared";

const SYSTEM_PROMPT_FILE = new URL("../prompts/system.md", import.meta.url);

/** The system prompt, with the word range for the current speaking rate filled in. */
export async function loadSystemPrompt(words: { min: number; max: number }): Promise<string> {
  const template = await Bun.file(SYSTEM_PROMPT_FILE).text();
  return template.replaceAll("{{minWords}}", String(words.min)).replaceAll("{{maxWords}}", String(words.max));
}

/** The text that goes with the PDF: which paper this is and which figures can be shown. */
export function buildUserPrompt(paper: PaperMetadata, figures: Figure[]): string {
  const authors =
    paper.authors.length > 3 ? `${paper.authors.slice(0, 3).join(", ")} et al.` : paper.authors.join(", ");
  const figureList = figures.length
    ? figures.map((figure) => `- ${figure.id}: ${figure.caption || "(no caption)"}`).join("\n")
    : "None. Set every segment's figure to null.";

  return [
    `Write the narration script for this paper (attached as a PDF).`,
    ``,
    `Title: ${paper.title}`,
    `Authors: ${authors}`,
    `arXiv: ${paper.arxivId}`,
    ``,
    `Figures that can be shown (ID: caption):`,
    figureList,
  ].join("\n");
}

/** JSON Schema for Gemini's answer. Figure IDs are limited to the ones that exist. */
export function responseSchema(figureIds: string[]): Record<string, unknown> {
  const figure = figureIds.length
    ? { anyOf: [{ type: "string", enum: figureIds }, { type: "null" }] }
    : { type: "null" };

  return {
    type: "object",
    properties: {
      title: { type: "string", description: "Short hook title, at most 60 characters." },
      segments: {
        type: "array",
        minItems: 6,
        maxItems: 12,
        items: {
          type: "object",
          properties: {
            text: { type: "string", description: "Narration: 1 to 3 spoken sentences." },
            figure: { ...figure, description: "ID of the figure shown during this segment, or null." },
          },
          required: ["text", "figure"],
        },
      },
    },
    required: ["title", "segments"],
  };
}
