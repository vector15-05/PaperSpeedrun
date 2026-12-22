// Every stage writes under papers/{arxivId}/{stage}/ (Claude.md section 6), so a
// rerun of one stage only touches its own folder.

export type Stage = "fetch" | "script" | "tts" | "render" | "publish";

/** Old-style IDs contain a slash (hep-th/9901001); keep each paper in one folder. */
export function paperDir(arxivId: string): string {
  return `papers/${arxivId.replaceAll("/", "_")}`;
}

export function stageKey(arxivId: string, stage: Stage, name = ""): string {
  const dir = `${paperDir(arxivId)}/${stage}/`;
  return name ? dir + name : dir;
}
