import fs from 'fs';
import path from 'path';

const pngPath = path.resolve('public/icon_256.png');
const icoPath = path.resolve('public/icon.ico');

const pngBuffer = fs.readFileSync(pngPath);

// 6 bytes ICONDIR + 16 bytes ICONDIRENTRY = 22 bytes header
const header = Buffer.alloc(22);

// ICONDIR
header.writeUInt16LE(0, 0); // reserved
header.writeUInt16LE(1, 2); // type 1 = icon
header.writeUInt16LE(1, 4); // count 1

// ICONDIRENTRY
header.writeUInt8(0, 6); // width 0 = 256
header.writeUInt8(0, 7); // height 0 = 256
header.writeUInt8(0, 8); // color count
header.writeUInt8(0, 9); // reserved
header.writeUInt16LE(1, 10); // color planes
header.writeUInt16LE(32, 12); // bits per pixel
header.writeUInt32LE(pngBuffer.length, 14); // image size
header.writeUInt32LE(22, 18); // offset

const icoBuffer = Buffer.concat([header, pngBuffer]);
fs.writeFileSync(icoPath, icoBuffer);
console.log('Successfully generated 256x256 icon.ico of size', icoBuffer.length);
