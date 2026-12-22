// RFC 1321 digest for the Baidu translation request signature only.
export function baiduSign(appid, query, salt, secret) {
  const data = new TextEncoder().encode(appid + query + salt + secret);
  const bytes = new Uint8Array(Math.ceil((data.length + 9) / 64) * 64);
  bytes.set(data);
  bytes[data.length] = 128;
  const view = new DataView(bytes.buffer);
  view.setBigUint64(bytes.length - 8, BigInt(data.length) * 8n, true);
  const state = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476];
  const shifts = [7,12,17,22, 5,9,14,20, 4,11,16,23, 6,10,15,21];
  for (let offset = 0; offset < bytes.length; offset += 64) {
    let [a, b, c, d] = state;
    for (let i = 0; i < 64; i++) {
      let f, j;
      if (i < 16) { f = (b & c) | (~b & d); j = i; }
      else if (i < 32) { f = (b & d) | (c & ~d); j = (5 * i + 1) % 16; }
      else if (i < 48) { f = b ^ c ^ d; j = (3 * i + 5) % 16; }
      else { f = c ^ (b | ~d); j = (7 * i) % 16; }
      const rotate = shifts[(i >> 4) * 4 + (i % 4)];
      const constant = Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32);
      const num = (a + f + constant + view.getUint32(offset + 4 * j, true)) | 0;
      [a, b, c, d] = [d, (b + ((num << rotate) | (num >>> (32 - rotate)))) | 0, b, c];
    }
    [a, b, c, d].forEach((v, i) => { state[i] = (state[i] + v) | 0; });
  }
  state.forEach((v, i) => view.setUint32(4 * i, v, true));
  return Array.from(bytes.subarray(0, 16), b => b.toString(16).padStart(2, '0')).join('');
}
