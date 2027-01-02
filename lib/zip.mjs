/** Minimal ZIP reader for the single-entry archives published by voidtools/ES. */
import { inflateRawSync } from 'node:zlib';

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;

/**
 * Extract one named entry from a ZIP buffer without touching the filesystem.
 * Supports stored (method 0) and deflated (method 8) entries; encrypted and ZIP64
 * archives are rejected because the release archives are small and plain.
 */
export function extractZipEntry(buffer, entryName = 'es.exe', {
  maxCompressedBytes = 10 * 1024 * 1024,
  maxUncompressedBytes = 50 * 1024 * 1024,
} = {}) {
  if (!Buffer.isBuffer(buffer)) throw new TypeError('ZIP data must be a Buffer.');
  if (buffer.length < 22) throw new Error('ZIP archive is too short.');
  let eocd = -1;
  const lowest = Math.max(0, buffer.length - 65557);
  for (let offset = buffer.length - 22; offset >= lowest; offset -= 1) {
    if (buffer.readUInt32LE(offset) === EOCD_SIGNATURE) { eocd = offset; break; }
  }
  if (eocd < 0) throw new Error('ZIP end of central directory not found.');
  const entryCount = buffer.readUInt16LE(eocd + 10);
  const centralOffset = buffer.readUInt32LE(eocd + 16);
  let offset = centralOffset;
  for (let index = 0; index < entryCount; index += 1) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== CENTRAL_SIGNATURE) {
      throw new Error('ZIP central directory is corrupt.');
    }
    const flags = buffer.readUInt16LE(offset + 8);
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const uncompressedSize = buffer.readUInt32LE(offset + 24);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const nameStart = offset + 46;
    const nameEnd = nameStart + nameLength;
    if (nameEnd > buffer.length) throw new Error('ZIP entry name is out of bounds.');
    const name = buffer.subarray(nameStart, nameEnd).toString('utf8').replace(/\\/g, '/');
    offset = nameEnd + extraLength + commentLength;
    if (name !== entryName && !name.endsWith('/' + entryName)) continue;
    if ((flags & 0x1) !== 0) throw new Error('Encrypted ZIP entries are not supported.');
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff) {
      throw new Error('ZIP64 archives are not supported.');
    }
    if (compressedSize > maxCompressedBytes || uncompressedSize > maxUncompressedBytes) {
      throw new Error('ZIP entry exceeds the allowed size.');
    }
    if (localOffset + 30 > buffer.length || buffer.readUInt32LE(localOffset) !== LOCAL_SIGNATURE) {
      throw new Error('ZIP local header is corrupt.');
    }
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > buffer.length) throw new Error('ZIP entry data is out of bounds.');
    const compressed = buffer.subarray(dataStart, dataEnd);
    let data;
    if (method === 0) {
      data = Buffer.from(compressed);
    } else if (method === 8) {
      data = inflateRawSync(compressed, { maxOutputLength: maxUncompressedBytes });
    } else {
      throw new Error(`Unsupported ZIP compression method ${method}.`);
    }
    if (data.length !== uncompressedSize) throw new Error('ZIP entry size mismatch.');
    return data;
  }
  throw new Error(`ZIP entry not found: ${entryName}`);
}
