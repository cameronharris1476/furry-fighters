import zlib from "node:zlib";
import fs from "node:fs";

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function png(size, pixel) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixel(x, y, size);
      const i = row + 1 + x * 4;
      raw[i] = r;
      raw[i + 1] = g;
      raw[i + 2] = b;
      raw[i + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

function fox(x, y, size) {
  const nx = (x + 0.5) / size;
  const ny = (y + 0.5) / size;
  const dx = nx - 0.5;
  const dy = ny - 0.56;
  const inFace = dx * dx + dy * dy < 0.22 * 0.22;
  const leftEar = nx > 0.22 && nx < 0.42 && ny > 0.12 && ny < 0.4 && ny < 0.42 - (nx - 0.22) * 0.9;
  const rightEar = nx > 0.58 && nx < 0.78 && ny > 0.12 && ny < 0.4 && ny < 0.42 - (0.78 - nx) * 0.9;
  const bg = [20, 12, 24, 255];
  if (!(inFace || leftEar || rightEar)) return bg;
  const eyeL = (nx - 0.4) ** 2 + (ny - 0.54) ** 2 < 0.012;
  const eyeR = (nx - 0.6) ** 2 + (ny - 0.54) ** 2 < 0.012;
  const pupilL = (nx - 0.41) ** 2 + (ny - 0.54) ** 2 < 0.003;
  const pupilR = (nx - 0.61) ** 2 + (ny - 0.54) ** 2 < 0.003;
  if (pupilL || pupilR) return [26, 18, 12, 255];
  if (eyeL || eyeR) return [255, 246, 232, 255];
  return [242, 125, 34, 255];
}

fs.mkdirSync("public", { recursive: true });
fs.writeFileSync("public/icon-180.png", png(180, fox));
fs.writeFileSync("public/icon-512.png", png(512, fox));
console.log("icons written");
