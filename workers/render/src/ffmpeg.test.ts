import { expect, test } from "bun:test";
import { fitFigure, magickText, titlePointSize } from "./cards.ts";
import { buildRenderArgs, maxVideoKbps, type RenderPlan } from "./ffmpeg.ts";
import { chooseStart } from "./gameplay.ts";
import { MAX_FILE_BYTES } from "./layout.ts";

const plan: RenderPlan = {
  clip: { path: "/clips/a.mp4", start: 12.5, loop: false },
  narration: "/data/narration.wav",
  captions: "captions.ass",
  fontsDir: "fonts",
  overlays: [
    { file: "title.png", x: 60, y: 250, start: 0, end: 2.5 },
    { file: "fig1.png", x: 40, y: 300, start: 10, end: 20 },
  ],
  durationSeconds: 80,
  output: "reel.mp4",
};

test("the render command seeks the clip, maps the narration and encodes to spec", () => {
  const args = buildRenderArgs(plan);
  const joined = args.join(" ");
  expect(joined).toContain("-ss 12.500 -t 80.000 -i /clips/a.mp4 -i /data/narration.wav");
  expect(joined).toContain("-loop 1 -framerate 30 -t 10.000 -i fig1.png");
  expect(joined).toContain("-pix_fmt yuv420p");
  expect(joined).toContain("-movflags +faststart");
  expect(joined).toContain("-ar 48000 -ac 2");
  expect(args.slice(args.indexOf("-map"), args.indexOf("-map") + 4)).toEqual(["-map", "[vout]", "-map", "[aout]"]);
});

test("the filter graph chains every card, then the captions", () => {
  const args = buildRenderArgs(plan);
  const graph = args[args.indexOf("-filter_complex") + 1]!;
  expect(graph).toContain("scale=1080:1920");
  expect(graph).toContain("colorchannelmixer=rr=0.8:gg=0.8:bb=0.8");
  expect(graph).toContain("setpts=PTS-STARTPTS+10.000/TB[c1]");
  expect(graph).toContain("[v1][c1]overlay=x=40:y=300:eof_action=pass");
  expect(graph).toContain("[v2]subtitles=filename=captions.ass:fontsdir=fonts[vout]");
  expect(graph).toContain("[1:a]aresample=48000,apad[aout]");
});

test("a clip shorter than the reel loops instead of seeking", () => {
  const joined = buildRenderArgs({ ...plan, clip: { path: "/clips/a.mp4", start: 0, loop: true } }).join(" ");
  expect(joined).toContain("-stream_loop -1 -t 80.000 -i /clips/a.mp4");
  expect(joined).not.toContain("-ss");
});

test("the bitrate cap keeps even a 120 s reel under the size limit", () => {
  for (const seconds of [60, 90, 120]) {
    const bytes = ((maxVideoKbps(seconds) + 160) * 1000 * seconds) / 8;
    expect(bytes).toBeLessThan(MAX_FILE_BYTES * 0.95);
  }
});

test("chooseStart fits the reel inside the clip, or loops a short clip", () => {
  expect(chooseStart(600, 80, () => 0.5)).toEqual({ start: 260, loop: false });
  expect(chooseStart(600, 80, () => 0.999999).start).toBeLessThanOrEqual(520);
  expect(chooseStart(60, 80, () => 0.5)).toEqual({ start: 0, loop: true });
});

test("fitFigure fits the figure area and grows small figures at most 2x", () => {
  expect(fitFigure(1600, 800)).toEqual({ width: 952, height: 476 });
  expect(fitFigure(1086, 1600)).toEqual({ width: 497, height: 732 });
  expect(fitFigure(200, 100)).toEqual({ width: 400, height: 200 });
});

test("magickText escapes ImageMagick's special characters", () => {
  expect(magickText("50% @home \\n")).toBe("50%% \\@home \\\\n");
});

test("long titles get smaller text", () => {
  expect(titlePointSize("Attention Is All You Need")).toBeGreaterThan(titlePointSize("x".repeat(90)));
});
