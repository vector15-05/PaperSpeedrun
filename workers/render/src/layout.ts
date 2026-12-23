// Frame layout and timing for every reel (Claude.md section 5). Pixel values are
// for the 1080x1920 output frame.

export const WIDTH = 1080;
export const HEIGHT = 1920;
export const FPS = 30;

/** Platform buttons cover the top 10% and bottom 15%: keep text out of them. */
export const SAFE_TOP = Math.round(HEIGHT * 0.1); // 192
export const SAFE_BOTTOM = Math.round(HEIGHT * 0.85); // 1632

/** Gameplay brightness: 0.8 darkens it about 20% so the text stays readable. */
export const BACKGROUND_BRIGHTNESS = 0.8;

/** Figure cards sit in this band above the captions and never reach them. */
export const FIGURE_AREA = { top: 210, bottom: 990, maxWidth: 1000 } as const;
export const CARD_PADDING = 24;
export const CARD_RADIUS = 28;

/** Captions are centred on this point, in the lower half of the middle third. */
export const CAPTION_CENTER = { x: WIDTH / 2, y: 1130 } as const;
export const CAPTION_FONT_SIZE = 84;
export const CAPTION_MARGIN = 70;

/** Title card: the first seconds, over the start of the narration. */
export const TITLE_SECONDS = 2.5;
export const TITLE_TOP = 250;
/** End card: silent seconds added after the narration. */
export const END_SECONDS = 2.5;
/** Width of the title and end card panels. */
export const PANEL_WIDTH = 960;

export const FADE_SECONDS = 0.25;
/** A figure shown for less time than this (after the title card) is dropped. */
export const MIN_FIGURE_SECONDS = 1;

export const COLORS = {
  text: "#FFFFFF",
  highlight: "#FFE500",
  muted: "#D8D8D8",
  panel: "rgba(0,0,0,0.62)",
} as const;

/** File size limit for a reel (section 5), with headroom for the audio and container. */
export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const VIDEO_BUDGET_BYTES = 45 * 1024 * 1024;
export const AUDIO_KBPS = 160;
/** Platforms recompress uploads to about 3-4 Mbps; more only wastes the size budget. */
export const MAX_VIDEO_KBPS = 3500;
