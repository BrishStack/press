export interface Size {
  width?: number;
  height?: number;
}
type Read = (data: Buffer) => [width: number, height: number] | Size | undefined;

/** Whether the picture is shown on its side: the direction 5 to 8 in the EXIF data, which browsers follow. */
function isTurned(exif: Buffer): boolean {
  if (exif.toString('latin1', 0, 6) !== 'Exif\0\0') return false;
  const tiff = exif.subarray(6);
  const small = tiff.toString('latin1', 0, 2) === 'II';
  const two = (at: number) => (small ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at));
  const start = small ? tiff.readUInt32LE(4) : tiff.readUInt32BE(4);
  for (let entry = 0; entry < two(start); entry++) {
    const at = start + 2 + entry * 12;
    if (two(at) === 0x0112) return two(at + 8) >= 5;
  }
  return false;
}

const jpeg: Read = (data) => {
  if (data.readUInt16BE(0) !== 0xffd8) return undefined;
  let turned = false;
  let at = 2;
  for (;;) {
    if (data[at] !== 0xff) return undefined;
    const marker = data[at + 1]!;
    // A filling byte.
    if (marker === 0xff) at++;
    // The frame: C0 to CF, but for three that are tables.
    else if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      const [height, width] = [data.readUInt16BE(at + 5), data.readUInt16BE(at + 7)];
      return turned ? [height, width] : [width, height];
    } else {
      const length = data.readUInt16BE(at + 2);
      if (marker === 0xe1) turned ||= isTurned(data.subarray(at + 4, at + 2 + length));
      at += 2 + length;
    }
  }
};

const webp: Read = (data) => {
  if (data.toString('latin1', 8, 12) !== 'WEBP') return undefined;
  const kind = data.toString('latin1', 12, 16);
  if (kind === 'VP8 ') return [data.readUInt16LE(26) & 0x3fff, data.readUInt16LE(28) & 0x3fff];
  if (kind === 'VP8X') return [data.readUIntLE(24, 3) + 1, data.readUIntLE(27, 3) + 1];
  if (kind !== 'VP8L') return undefined;
  const bits = data.readUInt32LE(21);
  return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
};

/** The largest of its parts: a big picture is stored in tiles, next to the size of the whole. */
const avif: Read = (data) => {
  if (data.toString('latin1', 4, 8) !== 'ftyp') return undefined;
  let size: [number, number] | undefined;
  for (let at = data.indexOf('ispe'); at >= 0 && at < 65_536; at = data.indexOf('ispe', at + 4)) {
    const [width, height] = [data.readUInt32BE(at + 8), data.readUInt32BE(at + 12)];
    if (!size || width * height > size[0] * size[1]) size = [width, height];
  }
  return size;
};

/** A length of CSS in pixels. `undefined` for none or a part of the page, `NaN` for one that depends on the text. */
function toPixels(length: string): number | undefined {
  if (!length || length.endsWith('%')) return undefined;
  const [, number, unit = ''] = /^([\d.]+)([a-z]*)$/i.exec(length) ?? [];
  const units: Record<string, number> = { '': 1, px: 1, in: 96, cm: 96 / 2.54, mm: 96 / 25.4, pt: 96 / 72 };
  return Number(number) * (units[unit.toLowerCase()] ?? Number.NaN);
}

/** An SVG may leave its size open, and then it has none here. One side is enough when it says its shape. */
const svg: Read = (data) => {
  const text = data.toString('utf8', 0, 65_536).replace(/<!--[\s\S]*?(?:-->|$)/g, '');
  const start = text.search(/<svg[\s>/]/);
  const tag = start < 0 ? undefined : /^<svg(?:[^>"']|"[^"]*"|'[^']*')*>/.exec(text.slice(start))?.[0];
  if (!tag) return undefined;
  const value = (name: string) => new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)`).exec(tag)?.[1]?.trim() ?? '';
  const [width, height] = [toPixels(value('width')), toPixels(value('height'))];
  const [, , across = Number.NaN, down = Number.NaN] = value('viewBox')
    .split(/[\s,]+/)
    .map(Number);
  const size: [number, number] = [
    width ?? (height === undefined ? across : (height * across) / down),
    height ?? (width === undefined ? down : (width * down) / across),
  ];
  return size.every(Number.isFinite) ? size : {};
};

const READ: Record<string, Read> = {
  png: (data) => (data.readUInt32BE(0) === 0x89504e47 ? [data.readUInt32BE(16), data.readUInt32BE(20)] : undefined),
  gif: (data) => (data.toString('latin1', 0, 3) === 'GIF' ? [data.readUInt16LE(6), data.readUInt16LE(8)] : undefined),
  jpg: jpeg,
  jpeg,
  webp,
  avif,
  svg,
};

/** The end of its name in small letters, when it is that of a picture. */
export function pictureType(file: string): string | undefined {
  const type = /\.(\w+)$/.exec(file)?.[1]?.toLowerCase();
  return type && Object.hasOwn(READ, type) ? type : undefined;
}

/** The size of a picture in whole pixels. `undefined` when the file is damaged. */
export function pictureSize(data: Buffer | Uint8Array, type: string): Size | undefined {
  try {
    const size = READ[type]!(Buffer.from(data.buffer, data.byteOffset, data.byteLength));
    if (!Array.isArray(size)) return size;
    const [width, height] = size.map(Math.round);
    return width! > 0 && height! > 0 ? { width: width!, height: height! } : undefined;
  } catch {
    // It ends too early.
    return undefined;
  }
}
