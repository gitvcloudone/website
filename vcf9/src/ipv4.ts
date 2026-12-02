// IPv4 helpers: addresses as numbers, subnets as { net, prefix }. The same rules as the guided app's IP plan (studio/src/ip.ts).
export interface Subnet { net: number; prefix: number; hostBits: boolean }
export const ipNum = (t: string) => {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(t).trim()); if (!m) return null;
  const o = m.slice(1).map(Number); return o.some(x => x > 255) ? null : ((o[0] << 24) >>> 0) + (o[1] << 16) + (o[2] << 8) + o[3];
};
export const ipText = (n: number) => [24, 16, 8, 0].map(s => (n >>> s) & 255).join(".");
export function parseCidr(t: string): Subnet | null {
  const m = /^([\d.]+)\/(\d{1,2})$/.exec(String(t).trim()); if (!m) return null;
  const a = ipNum(m[1]), p = Number(m[2]); if (a === null || p > 32) return null;
  const net = p === 0 ? 0 : (a & (~0 << (32 - p))) >>> 0;
  return { net, prefix: p, hostBits: net !== a };
}
export const sizeOf = (p: number) => 2 ** (32 - p);
export const overlaps = (a: Pick<Subnet, "net" | "prefix">, b: Pick<Subnet, "net" | "prefix">) => a.net < b.net + sizeOf(b.prefix) && b.net < a.net + sizeOf(a.prefix);
export const cidrText = (s: Pick<Subnet, "net" | "prefix">) => `${ipText(s.net)}/${s.prefix}`;
/** smallest subnet (largest prefix) holding n addresses, network and broadcast included */
export const prefixFor = (n: number) => { let p = 32; while (p > 0 && sizeOf(p) < n) p--; return p; };
