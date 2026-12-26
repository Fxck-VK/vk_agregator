// Store the small UTF-8 XML parts as uncompressed ZIP records (ECMA-376 / OPC).
export function officeParts(parts: Map<string, string | Uint8Array<ArrayBuffer>>) {
  const encoder = new TextEncoder();
  const files: Uint8Array<ArrayBuffer>[] = [], directory: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0, centralSize = 0;
  for (const [path, content] of parts) {
    const name = encoder.encode(path);
    const bytes = typeof content === "string" ? encoder.encode(content) : content;
    let crc = -1;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    const local = new Uint8Array(30 + name.length);
    const header = new DataView(local.buffer);
    header.setUint32(0, 0x04034b50, true);
    header.setUint16(4, 20, true);
    header.setUint16(12, 33, true);
    header.setUint32(14, ~crc, true);
    header.setUint32(18, bytes.length, true);
    header.setUint32(22, bytes.length, true);
    header.setUint16(26, name.length, true);
    local.set(name, 30);
    files.push(local, bytes);
    const central = new Uint8Array(46 + name.length);
    const index = new DataView(central.buffer);
    index.setUint32(0, 0x02014b50, true);
    index.setUint16(4, 20, true);
    central.set(local.subarray(4, 28), 6);
    index.setUint32(42, offset, true);
    central.set(name, 46);
    directory.push(central);
    centralSize += central.length;
    offset += local.length + bytes.length;
  }
  const end = new Uint8Array(22), footer = new DataView(end.buffer);
  footer.setUint32(0, 0x06054b50, true);
  footer.setUint16(8, parts.size, true);
  footer.setUint16(10, parts.size, true);
  footer.setUint32(12, centralSize, true);
  footer.setUint32(16, offset, true);
  return [...files, ...directory, end];
}


export function officeBytes(parts: Map<string, string | Uint8Array<ArrayBuffer>>) {
  const buffers = officeParts(parts);
  const bytes = new Uint8Array(buffers.reduce((sum, item) => sum + item.byteLength, 0));
  let offset = 0;
  for (const data of buffers) { bytes.set(data, offset); offset += data.byteLength; }
  return bytes;
}
