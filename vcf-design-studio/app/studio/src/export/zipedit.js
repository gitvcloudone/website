// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Reading a zip and writing it back with some entries changed: for filling in an existing Office file (an .xlsx the user picks)
// without a library. Unchanged entries keep their compressed bytes as they were; changed ones are compressed again with the
// platform's CompressionStream ("deflate-raw", in browsers and Node 18+), or stored when it isn't there. No zip64, no encryption.
import { crc32 } from "./zip.js";

                                                                                                                                                                

const dec = new TextDecoder(), enc = new TextEncoder();

/** The entries of a zip, from its central directory. Throws on what isn't a zip (or is a zip64 or encrypted one). */
export function readZip(b            )            {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let e = -1; for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65535); i--) if (v.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error("it isn't an Excel file (no zip directory)");
  const n = v.getUint16(e + 10, true), cdOff = v.getUint32(e + 16, true), out            = [];
  if (cdOff === 0xffffffff || n === 0xffff) throw new Error("the file is too large to read here");
  let p = cdOff;
  for (let i = 0; i < n; i++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error("the file's zip directory is damaged");
    const flags = v.getUint16(p + 8, true), method = v.getUint16(p + 10, true), time = v.getUint16(p + 12, true), date = v.getUint16(p + 14, true);
    const crc = v.getUint32(p + 16, true), csize = v.getUint32(p + 20, true), usize = v.getUint32(p + 24, true);
    const nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), lo = v.getUint32(p + 42, true);
    if (flags & 1) throw new Error("the file is encrypted (password protected)");
    const name = dec.decode(b.subarray(p + 46, p + 46 + nl));
    const lnl = v.getUint16(lo + 26, true), lxl = v.getUint16(lo + 28, true), start = lo + 30 + lnl + lxl;
    out.push({ name, method, crc, csize, usize, flags: flags & ~0x0008, time, date, raw: b.subarray(start, start + csize) });
    p += 46 + nl + xl + cl;
  }
  return out;
}

async function pipe(data            , t                                         )                      {
  const s = new Blob([data            ]).stream().pipeThrough(t                                                      );
  return new Uint8Array(await new Response(s).arrayBuffer());
}
/** An entry's bytes, inflated when it's compressed. */
export async function itemData(it         )                      {
  if (it.method === 0) return it.raw;
  if (it.method !== 8) throw new Error(`${it.name} uses a compression this tool can't read`);
  if (typeof DecompressionStream === "undefined") throw new Error("this browser can't read compressed files");
  return pipe(it.raw, new DecompressionStream("deflate-raw"                     )                                                      );
}
export const itemText = async (it         ) => dec.decode(await itemData(it));

/** A changed entry: deflated when the platform can, else stored. */
export async function newItem(old         , data                     )                   {
  const u = typeof data === "string" ? enc.encode(data) : data, crc = crc32(u);
  if (typeof CompressionStream !== "undefined") {
    const raw = await pipe(u, new CompressionStream("deflate-raw"                     )                                                      );
    return { ...old, method: 8, crc, csize: raw.length, usize: u.length, raw };
  }
  return { ...old, method: 0, crc, csize: u.length, usize: u.length, raw: u };
}

/** The entries as a zip again, in order. */
export function writeZip(items           )             {
  const parts               = [], central               = [];
  let offset = 0;
  for (const it of items) {
    const name = enc.encode(it.name), flags = it.flags | 0x0800;
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, flags, true); h.setUint16(8, it.method, true);
    h.setUint16(10, it.time, true); h.setUint16(12, it.date, true); h.setUint32(14, it.crc, true); h.setUint32(18, it.csize, true); h.setUint32(22, it.usize, true);
    h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
    parts.push(new Uint8Array(h.buffer), name, it.raw);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, flags, true); c.setUint16(10, it.method, true);
    c.setUint16(12, it.time, true); c.setUint16(14, it.date, true); c.setUint32(16, it.crc, true); c.setUint32(20, it.csize, true); c.setUint32(24, it.usize, true);
    c.setUint16(28, name.length, true); c.setUint32(42, offset, true);
    central.push(new Uint8Array(c.buffer), name);
    offset += 30 + name.length + it.raw.length;
  }
  const cdSize = central.reduce((a, b) => a + b.length, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, items.length, true); end.setUint16(10, items.length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)], out = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
  let p = 0; for (const b of all) { out.set(b, p); p += b.length; }
  return out;
}
