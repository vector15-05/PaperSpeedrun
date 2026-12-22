import { expect, test } from "bun:test";
import { chooseColumns, pngSize } from "./images.ts";

test("chooseColumns puts tall panels side by side and wide panels in a stack", () => {
  expect(chooseColumns([0.5, 0.5])).toBe(2);
  expect(chooseColumns([3, 3])).toBe(1);
  expect(chooseColumns([1, 1, 1, 1])).toBe(2);
});

test("pngSize reads width and height from the header", () => {
  const header = new Uint8Array(24);
  header.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const view = new DataView(header.buffer);
  view.setUint32(16, 1280);
  view.setUint32(20, 720);
  expect(pngSize(header)).toEqual({ width: 1280, height: 720 });
  expect(() => pngSize(new Uint8Array(24))).toThrow("not a PNG");
});
