import { describe, expect, it } from 'vitest';
import { pictureSize } from '../src/pages/picture.js';
import { png } from './folder.js';

const bytes = (...parts: (string | number[])[]) =>
  Buffer.concat(parts.map((part) => (typeof part === 'string' ? Buffer.from(part, 'latin1') : Buffer.from(part))));
/** A JPEG of 300 × 200, with this direction in its EXIF data. */
const jpeg = (turn?: number, order: 'II' | 'MM' = 'MM') => {
  const two = (value: number) => (order === 'MM' ? [value >> 8, value & 255] : [value & 255, value >> 8]);
  const four = (value: number) => (order === 'MM' ? [0, 0, ...two(value)] : [...two(value), 0, 0]);
  const exif = bytes('Exif\0\0', order, two(42), four(8), two(1), two(0x0112), two(3), four(1), two(turn ?? 1), [0, 0]);
  return bytes(
    [0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0],
    ...(turn ? [[0xff, 0xe1, 0, exif.length + 2], [...exif]] : []),
    [0xff, 0xc4, 0, 3, 0],
    [0xff, 0xff, 0xc2, 0, 11, 8, 0, 200, 1, 44, 1, 1, 0x11, 0],
  );
};

describe('the size of a picture', () => {
  it.each([
    ['png', png(300, 200)],
    ['gif', bytes('GIF89a', [44, 1, 200, 0])],
    ['jpg', jpeg()],
    ['jpeg', jpeg(3)],
    ['webp', bytes('RIFF\0\0\0\0WEBPVP8 ', [0, 0, 0, 0, 0, 0, 0, 0x9d, 1, 0x2a, 44, 1, 200, 0])],
    ['webp', bytes('RIFF\0\0\0\0WEBPVP8L', [0, 0, 0, 0, 0x2f, 0x2b, 0xc1, 0x31, 0])],
    ['webp', bytes('RIFF\0\0\0\0WEBPVP8X', [10, 0, 0, 0, 0, 0, 0, 0, 43, 1, 0, 199, 0, 0])],
    ['avif', bytes([0, 0, 0, 20], 'ftypavif', [0, 0, 0, 20], 'ispe', [0, 0, 0, 0, 0, 0, 1, 44, 0, 0, 0, 200])],
    ['svg', bytes('<?xml version="1.0"?><!-- <svg width="1" height="1"> --><svg width="300px" height="200">')],
    ['svg', bytes(`<svg xmlns="x" viewBox='0 0 300 200' stroke-width="9"><rect width="5" height="5"/>`)],
    ['svg', bytes('<svg width="300" viewBox="0 0 30 20">')],
    ['svg', bytes('<svg width="100%" height="200" viewBox="0 0 30 20">')],
    ['svg', bytes('<svg width="3.125in" height="150pt">')],
    ['svg', bytes('<svg width="79.375mm" height="5.291667cm">')],
    ['svg', bytes('<svg width="100%" height="100%" viewBox="0,0,300,200">')],
  ])('is read from %s', (type, data) => {
    expect(pictureSize(data, type)).toEqual({ width: 300, height: 200 });
  });

  it('is turned with the picture', () => {
    expect(pictureSize(jpeg(6), 'jpg')).toEqual({ width: 200, height: 300 });
    expect(pictureSize(jpeg(8, 'II'), 'jpg')).toEqual({ width: 200, height: 300 });
  });

  it('may be left open by an SVG', () => {
    for (const open of ['', ' width="5"', ' width="2em" height="1em" viewBox="0 0 9 9"', ' viewBox="0 0 x"'])
      expect(pictureSize(bytes(`<svg${open}>`), 'svg'), open).toEqual({});
    expect(pictureSize(bytes('<svg width="24" viewBox="0 0 512 512">'), 'svg')).toEqual({ width: 24, height: 24 });
  });

  it('is looked for at the start only, and fast', () => {
    for (const piece of ['<!--', '<svg ', '<svg "', '<!-- x --><svg']) {
      const start = performance.now();
      pictureSize(bytes(piece.repeat(200_000)), 'svg');
      expect(performance.now() - start, piece).toBeLessThan(500);
    }
  });

  it('is not there in a damaged file', () => {
    for (const type of ['png', 'gif', 'jpg', 'webp', 'avif', 'svg'])
      for (const data of [bytes(''), bytes('nonsense'), png(1, 1).subarray(0, 18), jpeg(6).subarray(0, 30), png(0, 5)])
        if (!(type === 'jpg' && data.length > 100)) expect(pictureSize(data, type), type).toBeUndefined();
  });
});
