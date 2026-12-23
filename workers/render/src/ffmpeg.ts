import {
  AUDIO_KBPS,
  BACKGROUND_BRIGHTNESS,
  FADE_SECONDS,
  FPS,
  HEIGHT,
  MAX_VIDEO_KBPS,
  VIDEO_BUDGET_BYTES,
  WIDTH,
} from "./layout.ts";

// The ffmpeg command that composes the reel. ffmpeg runs inside a work folder, so
// the files the filter graph names (captions.ass, fonts/, card PNGs) are plain
// relative names that need no escaping.

export interface Overlay {
  /** PNG in the work folder. */
  file: string;
  x: number;
  y: number;
  start: number;
  end: number;
}

export interface RenderPlan {
  clip: { path: string; start: number; loop: boolean };
  narration: string;
  /** ASS file and fonts folder, relative to the work folder. */
  captions: string;
  fontsDir: string;
  overlays: Overlay[];
  durationSeconds: number;
  output: string;
}

const seconds = (value: number) => value.toFixed(3);

/** Cap the video bitrate so a reel stays under the file size limit. */
export function maxVideoKbps(durationSeconds: number): number {
  const total = Math.floor((VIDEO_BUDGET_BYTES * 8) / durationSeconds / 1000);
  return Math.min(MAX_VIDEO_KBPS, total - AUDIO_KBPS);
}

export function buildRenderArgs(plan: RenderPlan): string[] {
  const inputs: string[] = [];
  if (plan.clip.loop) inputs.push("-stream_loop", "-1");
  else inputs.push("-ss", seconds(plan.clip.start));
  inputs.push("-t", seconds(plan.durationSeconds), "-i", plan.clip.path, "-i", plan.narration);
  for (const overlay of plan.overlays) {
    inputs.push("-loop", "1", "-framerate", String(FPS), "-t", seconds(overlay.end - overlay.start), "-i", overlay.file);
  }

  // Crop the largest 9:16 area from the centre, darken it at the clip's own size
  // (cheaper than after scaling), then scale to the output frame.
  const b = BACKGROUND_BRIGHTNESS;
  const graph = [
    `[0:v]crop=w='trunc(min(iw\\,ih*9/16)/2)*2':h='trunc(min(ih\\,iw*16/9)/2)*2',` +
      `colorchannelmixer=rr=${b}:gg=${b}:bb=${b},` +
      `scale=${WIDTH}:${HEIGHT}:flags=lanczos,setsar=1,fps=${FPS},format=yuv420p[v0]`,
  ];

  // Cards fade in and out, shifted to their start time; before and after it the
  // gameplay shows through (eof_action=pass).
  plan.overlays.forEach((overlay, i) => {
    const length = overlay.end - overlay.start;
    const fade = Math.min(FADE_SECONDS, length / 2);
    graph.push(
      `[${i + 2}:v]format=rgba,` +
        `fade=t=in:st=0:d=${seconds(fade)}:alpha=1,` +
        `fade=t=out:st=${seconds(length - fade)}:d=${seconds(fade)}:alpha=1,` +
        `setpts=PTS-STARTPTS+${seconds(overlay.start)}/TB[c${i}]`,
      `[v${i}][c${i}]overlay=x=${overlay.x}:y=${overlay.y}:eof_action=pass:format=auto[v${i + 1}]`,
    );
  });

  // Captions go on last, above everything else.
  graph.push(`[v${plan.overlays.length}]subtitles=filename=${plan.captions}:fontsdir=${plan.fontsDir}[vout]`);
  // The narration is the only audio (R-5); pad it with silence under the end card.
  graph.push(`[1:a]aresample=48000,apad[aout]`);

  const kbps = maxVideoKbps(plan.durationSeconds);
  return [
    "ffmpeg",
    "-hide_banner",
    "-loglevel",
    "error",
    "-y",
    ...inputs,
    "-filter_complex",
    graph.join(";"),
    "-map",
    "[vout]",
    "-map",
    "[aout]",
    "-t",
    seconds(plan.durationSeconds),
    "-c:v",
    "libx264",
    "-preset",
    "medium",
    "-crf",
    "23",
    "-maxrate",
    `${kbps}k`,
    "-bufsize",
    `${kbps * 2}k`,
    "-pix_fmt",
    "yuv420p",
    "-profile:v",
    "high",
    "-r",
    String(FPS),
    "-c:a",
    "aac",
    "-b:a",
    `${AUDIO_KBPS}k`,
    "-ar",
    "48000",
    "-ac",
    "2",
    "-movflags",
    "+faststart",
    plan.output,
  ];
}

/** R-6: a frame from the title card. */
export function thumbnailArgs(video: string, atSeconds: number, output: string): string[] {
  return [
    "ffmpeg",
    "-hide_banner",
    "-loglevel",
    "error",
    "-y",
    "-ss",
    seconds(atSeconds),
    "-i",
    video,
    "-frames:v",
    "1",
    "-q:v",
    "3",
    output,
  ];
}
