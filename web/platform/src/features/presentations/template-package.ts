// Read only the XML parts required for the layout. Never extract paths to disk
// or forward the original package, relationships, macros or embedded objects.
export const templateFileLimit = 20 * 1024 * 1024;
const maxPart = 2 * 1024 * 1024;
const maxTotal = 12 * 1024 * 1024;

function valid(ok: unknown): asserts ok {
  if (!ok) throw new Error("Invalid PowerPoint package");
}

async function unpack(data: Uint8Array<ArrayBuffer>, size: number, stored: boolean) {
  if (stored) {
    valid(data.length === size);
    return data;
  }
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const bytes = new Uint8Array(size);
  let length = 0;
  const reader = stream.getReader();
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      valid(length + chunk.value.length <= size);
      bytes.set(chunk.value, length);
      length += chunk.value.length;
    }
  } finally { await reader.cancel(); }
  valid(length === size);
  return bytes;
}

export function openTemplate(buffer: ArrayBuffer) {
  valid(buffer.byteLength >= 22 && buffer.byteLength <= templateFileLimit);
  const view = new DataView(buffer);
  const word = (at: number) => view.getUint16(at, true);
  const long = (at: number) => view.getUint32(at, true);
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const str = (at: number, len: number) => decoder.decode(new Uint8Array(buffer, at, len));
  let end = buffer.byteLength - 22;
  const min = Math.max(0, end - 65535);
  while (end >= min && long(end) !== 0x06054b50) end--;
  valid(end >= min && end + 22 + word(end + 20) === buffer.byteLength && long(end + 4) === 0);
  const count = word(end + 10);
  const directory = long(end + 16);
  valid(count > 0 && count <= 4096 && word(end + 8) === count && directory + long(end + 12) === end);
  const entries = new Map<string, number>();
  let cursor = directory;
  for (let i = 0; i < count; i++) {
    valid(long(cursor) === 0x02014b50 && !(word(cursor + 8) & 1));
    const length = word(cursor + 28);
    const name = str(cursor + 46, length);
    valid(!entries.has(name) && !/vbaProject|activeX|(?:^|\/)\.\.(?:\/|$)/i.test(name));
    entries.set(name, cursor);
    cursor += 46 + length + word(cursor + 30) + word(cursor + 32);
  }
  valid(cursor === end);

  let total = 0;
  const cache = new Map<string, XMLDocument>();
  async function read(name: string) {
    const pos = entries.get(name);
    if (pos === undefined) return;
    if (cache.has(name)) return cache.get(name);
    const at = long(pos + 42), method = word(pos + 10);
    const size = long(pos + 24), packed = long(pos + 20);
    total += size;
    valid(size > 0 && size <= maxPart && total <= maxTotal && cache.size < 64);
    valid(long(at) === 0x04034b50 && (method === 0 || method === 8) && method === word(at + 8));
    valid(!(word(at + 6) & 1) && str(at + 30, word(at + 26)) === name);
    const start = at + 30 + word(at + 26) + word(at + 28);
    valid(start + packed <= directory);
    const raw = await unpack(new Uint8Array(buffer, start, packed), size, method === 0);
    let crc = -1;
    for (const byte of raw) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    valid((~crc >>> 0) === long(pos + 16));
    const xml = decoder.decode(raw);
    valid(!/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(xml) && (xml.match(/</g)?.length ?? 0) < 40000);
    const document = new DOMParser().parseFromString(xml, "application/xml");
    valid(!document.getElementsByTagNameNS("*", "parsererror").length);
    cache.set(name, document);
    return document;
  }
  return { read, paths: Array.from(entries.keys()) };
}
