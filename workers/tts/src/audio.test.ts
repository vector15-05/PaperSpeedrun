import { expect, test } from "bun:test";
import { encodeWav, joinSegments } from "./audio.ts";

test("joinSegments inserts pauses and shifts word times onto the joined timeline", () => {
  const rate = 10; // 10 samples per second keeps the numbers readable
  const joined = joinSegments(
    [
      { id: 0, pcm: new Int16Array(20).fill(1), words: [{ text: "Hello", start: 0.2, end: 1.5 }] },
      { id: 1, pcm: new Int16Array(10).fill(2), words: [{ text: "again.", start: 0.1, end: 1.4 }] },
    ],
    rate,
    0.5,
  );

  expect(joined.durationSeconds).toBe(3.5);
  expect(joined.pcm.length).toBe(35);
  expect([...joined.pcm.slice(19, 26)]).toEqual([1, 0, 0, 0, 0, 0, 2]);
  expect(joined.segments).toEqual([
    { id: 0, start: 0, end: 2, words: [{ text: "Hello", start: 0.2, end: 1.5 }] },
    // the word end (2.5 + 1.4 = 3.9) is clamped to the end of its segment's audio
    { id: 1, start: 2.5, end: 3.5, words: [{ text: "again.", start: 2.6, end: 3.5 }] },
  ]);
});

test("encodeWav writes a valid 16-bit mono header", () => {
  const wav = encodeWav(new Int16Array([0, 1000, -1000]), 24000);
  const view = new DataView(wav.buffer);
  expect(new TextDecoder().decode(wav.subarray(0, 4))).toBe("RIFF");
  expect(new TextDecoder().decode(wav.subarray(8, 12))).toBe("WAVE");
  expect(view.getUint32(24, true)).toBe(24000);
  expect(view.getUint32(40, true)).toBe(6);
  expect(view.getInt16(46, true)).toBe(1000);
  expect(wav.byteLength).toBe(50);
});
