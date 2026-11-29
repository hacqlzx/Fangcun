// 逐字节移植自旧仓库 Core/ThirdParty/DESHelper.cs（WXRIW/QQMusicDecoder，MIT）。
// QQ QRC 使用的是这套 DES 变体，标准 TDEA 不保证等价，因此保留原始实现。

const ENCRYPT = 1
const DECRYPT = 0

const SBOX1 = [
  14, 4, 13, 1, 2, 15, 11, 8, 3, 10, 6, 12, 5, 9, 0, 7, 0, 15, 7, 4, 14, 2, 13, 1, 10, 6, 12, 11, 9,
  5, 3, 8, 4, 1, 14, 8, 13, 6, 2, 11, 15, 12, 9, 7, 3, 10, 5, 0, 15, 12, 8, 2, 4, 9, 1, 7, 5, 11, 3,
  14, 10, 0, 6, 13,
]
const SBOX2 = [
  15, 1, 8, 14, 6, 11, 3, 4, 9, 7, 2, 13, 12, 0, 5, 10, 3, 13, 4, 7, 15, 2, 8, 15, 12, 0, 1, 10, 6,
  9, 11, 5, 0, 14, 7, 11, 10, 4, 13, 1, 5, 8, 12, 6, 9, 3, 2, 15, 13, 8, 10, 1, 3, 15, 4, 2, 11, 6,
  7, 12, 0, 5, 14, 9,
]
const SBOX3 = [
  10, 0, 9, 14, 6, 3, 15, 5, 1, 13, 12, 7, 11, 4, 2, 8, 13, 7, 0, 9, 3, 4, 6, 10, 2, 8, 5, 14, 12,
  11, 15, 1, 13, 6, 4, 9, 8, 15, 3, 0, 11, 1, 2, 12, 5, 10, 14, 7, 1, 10, 13, 0, 6, 9, 8, 7, 4, 15,
  14, 3, 11, 5, 2, 12,
]
const SBOX4 = [
  7, 13, 14, 3, 0, 6, 9, 10, 1, 2, 8, 5, 11, 12, 4, 15, 13, 8, 11, 5, 6, 15, 0, 3, 4, 7, 2, 12, 1,
  10, 14, 9, 10, 6, 9, 0, 12, 11, 7, 13, 15, 1, 3, 14, 5, 2, 8, 4, 3, 15, 0, 6, 10, 10, 13, 8, 9, 4,
  5, 11, 12, 7, 2, 14,
]
const SBOX5 = [
  2, 12, 4, 1, 7, 10, 11, 6, 8, 5, 3, 15, 13, 0, 14, 9, 14, 11, 2, 12, 4, 7, 13, 1, 5, 0, 15, 10, 3,
  9, 8, 6, 4, 2, 1, 11, 10, 13, 7, 8, 15, 9, 12, 5, 6, 3, 0, 14, 11, 8, 12, 7, 1, 14, 2, 13, 6, 15,
  0, 9, 10, 4, 5, 3,
]
const SBOX6 = [
  12, 1, 10, 15, 9, 2, 6, 8, 0, 13, 3, 4, 14, 7, 5, 11, 10, 15, 4, 2, 7, 12, 9, 5, 6, 1, 13, 14, 0,
  11, 3, 8, 9, 14, 15, 5, 2, 8, 12, 3, 7, 0, 4, 10, 1, 13, 11, 6, 4, 3, 2, 12, 9, 5, 15, 10, 11, 14,
  1, 7, 6, 0, 8, 13,
]
const SBOX7 = [
  4, 11, 2, 14, 15, 0, 8, 13, 3, 12, 9, 7, 5, 10, 6, 1, 13, 0, 11, 7, 4, 9, 1, 10, 14, 3, 5, 12, 2,
  15, 8, 6, 1, 4, 11, 13, 12, 3, 7, 14, 10, 15, 6, 8, 0, 5, 9, 2, 6, 11, 13, 8, 1, 4, 10, 7, 9, 5,
  0, 15, 14, 2, 3, 12,
]
const SBOX8 = [
  13, 2, 8, 4, 6, 15, 11, 1, 10, 9, 3, 14, 5, 0, 12, 7, 1, 15, 13, 8, 10, 3, 7, 4, 12, 5, 6, 11, 0,
  14, 9, 2, 7, 11, 4, 1, 9, 12, 14, 2, 0, 6, 10, 13, 15, 3, 5, 8, 2, 1, 14, 7, 4, 10, 8, 13, 15, 12,
  9, 0, 3, 5, 6, 11,
]

const KEY_RND_SHIFT = [1, 1, 2, 2, 2, 2, 2, 2, 1, 2, 2, 2, 2, 2, 2, 1]
const KEY_PERM_C = [
  56, 48, 40, 32, 24, 16, 8, 0, 57, 49, 41, 33, 25, 17, 9, 1, 58, 50, 42, 34, 26, 18, 10, 2, 59, 51,
  43, 35,
]
const KEY_PERM_D = [
  62, 54, 46, 38, 30, 22, 14, 6, 61, 53, 45, 37, 29, 21, 13, 5, 60, 52, 44, 36, 28, 20, 12, 4, 27,
  19, 11, 3,
]
const KEY_COMPRESSION = [
  13, 16, 10, 23, 0, 4, 2, 27, 14, 5, 20, 9, 22, 18, 11, 3, 25, 7, 15, 6, 26, 19, 12, 1, 40, 51, 30,
  36, 46, 54, 29, 39, 50, 44, 32, 47, 43, 48, 38, 55, 33, 52, 45, 41, 49, 35, 28, 31,
]

function bitnum(a: Uint8Array, b: number, c: number): number {
  const index = Math.floor(b / 32) * 4 + 3 - Math.floor((b % 32) / 8)
  const byte = a[index] ?? 0
  return ((byte >> (7 - (b % 8))) & 0x01) << c
}

function bitnumIntr(a: number, b: number, c: number): number {
  return ((a >>> (31 - b)) & 0x00000001) << c
}

function bitnumIntl(a: number, b: number, c: number): number {
  return ((((a << b) >>> 0) & 0x80000000) >>> c) >>> 0
}

function sboxBit(a: number): number {
  return ((a & 0x20) | ((a & 0x1f) >>> 1) | ((a & 0x01) << 4)) & 0xff
}

export type DesRoundKeys = Uint8Array[]

function keySchedule(key: Uint8Array, mode: number): DesRoundKeys {
  const schedule: DesRoundKeys = Array.from({ length: 16 }, () => new Uint8Array(6))
  let c = 0
  let d = 0
  for (let i = 0, j = 31; i < 28; i += 1, j -= 1) {
    c = (c | bitnum(key, KEY_PERM_C[i] ?? 0, j)) >>> 0
  }
  for (let i = 0, j = 31; i < 28; i += 1, j -= 1) {
    d = (d | bitnum(key, KEY_PERM_D[i] ?? 0, j)) >>> 0
  }

  for (let i = 0; i < 16; i += 1) {
    const shift = KEY_RND_SHIFT[i] ?? 1
    c = (((c << shift) | (c >>> (28 - shift))) & 0xfffffff0) >>> 0
    d = (((d << shift) | (d >>> (28 - shift))) & 0xfffffff0) >>> 0
    const target = mode === DECRYPT ? 15 - i : i
    const round = schedule[target]
    if (round === undefined) continue
    round.fill(0)
    let j = 0
    for (; j < 24; j += 1) {
      round[Math.floor(j / 8)]! |= bitnumIntr(c, KEY_COMPRESSION[j] ?? 0, 7 - (j % 8))
    }
    for (; j < 48; j += 1) {
      round[Math.floor(j / 8)]! |= bitnumIntr(d, (KEY_COMPRESSION[j] ?? 0) - 27, 7 - (j % 8))
    }
  }
  return schedule
}

function ip(state: [number, number], input: Uint8Array): void {
  state[0] =
    (bitnum(input, 57, 31) |
      bitnum(input, 49, 30) |
      bitnum(input, 41, 29) |
      bitnum(input, 33, 28) |
      bitnum(input, 25, 27) |
      bitnum(input, 17, 26) |
      bitnum(input, 9, 25) |
      bitnum(input, 1, 24) |
      bitnum(input, 59, 23) |
      bitnum(input, 51, 22) |
      bitnum(input, 43, 21) |
      bitnum(input, 35, 20) |
      bitnum(input, 27, 19) |
      bitnum(input, 19, 18) |
      bitnum(input, 11, 17) |
      bitnum(input, 3, 16) |
      bitnum(input, 61, 15) |
      bitnum(input, 53, 14) |
      bitnum(input, 45, 13) |
      bitnum(input, 37, 12) |
      bitnum(input, 29, 11) |
      bitnum(input, 21, 10) |
      bitnum(input, 13, 9) |
      bitnum(input, 5, 8) |
      bitnum(input, 63, 7) |
      bitnum(input, 55, 6) |
      bitnum(input, 47, 5) |
      bitnum(input, 39, 4) |
      bitnum(input, 31, 3) |
      bitnum(input, 23, 2) |
      bitnum(input, 15, 1) |
      bitnum(input, 7, 0)) >>>
    0

  state[1] =
    (bitnum(input, 56, 31) |
      bitnum(input, 48, 30) |
      bitnum(input, 40, 29) |
      bitnum(input, 32, 28) |
      bitnum(input, 24, 27) |
      bitnum(input, 16, 26) |
      bitnum(input, 8, 25) |
      bitnum(input, 0, 24) |
      bitnum(input, 58, 23) |
      bitnum(input, 50, 22) |
      bitnum(input, 42, 21) |
      bitnum(input, 34, 20) |
      bitnum(input, 26, 19) |
      bitnum(input, 18, 18) |
      bitnum(input, 10, 17) |
      bitnum(input, 2, 16) |
      bitnum(input, 60, 15) |
      bitnum(input, 52, 14) |
      bitnum(input, 44, 13) |
      bitnum(input, 36, 12) |
      bitnum(input, 28, 11) |
      bitnum(input, 20, 10) |
      bitnum(input, 12, 9) |
      bitnum(input, 4, 8) |
      bitnum(input, 62, 7) |
      bitnum(input, 54, 6) |
      bitnum(input, 46, 5) |
      bitnum(input, 38, 4) |
      bitnum(input, 30, 3) |
      bitnum(input, 22, 2) |
      bitnum(input, 14, 1) |
      bitnum(input, 6, 0)) >>>
    0
}

function invIp(state: [number, number], output: Uint8Array): void {
  output[3] =
    (bitnumIntr(state[1], 7, 7) |
      bitnumIntr(state[0], 7, 6) |
      bitnumIntr(state[1], 15, 5) |
      bitnumIntr(state[0], 15, 4) |
      bitnumIntr(state[1], 23, 3) |
      bitnumIntr(state[0], 23, 2) |
      bitnumIntr(state[1], 31, 1) |
      bitnumIntr(state[0], 31, 0)) >>>
    0

  output[2] =
    (bitnumIntr(state[1], 6, 7) |
      bitnumIntr(state[0], 6, 6) |
      bitnumIntr(state[1], 14, 5) |
      bitnumIntr(state[0], 14, 4) |
      bitnumIntr(state[1], 22, 3) |
      bitnumIntr(state[0], 22, 2) |
      bitnumIntr(state[1], 30, 1) |
      bitnumIntr(state[0], 30, 0)) >>>
    0

  output[1] =
    (bitnumIntr(state[1], 5, 7) |
      bitnumIntr(state[0], 5, 6) |
      bitnumIntr(state[1], 13, 5) |
      bitnumIntr(state[0], 13, 4) |
      bitnumIntr(state[1], 21, 3) |
      bitnumIntr(state[0], 21, 2) |
      bitnumIntr(state[1], 29, 1) |
      bitnumIntr(state[0], 29, 0)) >>>
    0

  output[0] =
    (bitnumIntr(state[1], 4, 7) |
      bitnumIntr(state[0], 4, 6) |
      bitnumIntr(state[1], 12, 5) |
      bitnumIntr(state[0], 12, 4) |
      bitnumIntr(state[1], 20, 3) |
      bitnumIntr(state[0], 20, 2) |
      bitnumIntr(state[1], 28, 1) |
      bitnumIntr(state[0], 28, 0)) >>>
    0

  output[7] =
    (bitnumIntr(state[1], 3, 7) |
      bitnumIntr(state[0], 3, 6) |
      bitnumIntr(state[1], 11, 5) |
      bitnumIntr(state[0], 11, 4) |
      bitnumIntr(state[1], 19, 3) |
      bitnumIntr(state[0], 19, 2) |
      bitnumIntr(state[1], 27, 1) |
      bitnumIntr(state[0], 27, 0)) >>>
    0

  output[6] =
    (bitnumIntr(state[1], 2, 7) |
      bitnumIntr(state[0], 2, 6) |
      bitnumIntr(state[1], 10, 5) |
      bitnumIntr(state[0], 10, 4) |
      bitnumIntr(state[1], 18, 3) |
      bitnumIntr(state[0], 18, 2) |
      bitnumIntr(state[1], 26, 1) |
      bitnumIntr(state[0], 26, 0)) >>>
    0

  output[5] =
    (bitnumIntr(state[1], 1, 7) |
      bitnumIntr(state[0], 1, 6) |
      bitnumIntr(state[1], 9, 5) |
      bitnumIntr(state[0], 9, 4) |
      bitnumIntr(state[1], 17, 3) |
      bitnumIntr(state[0], 17, 2) |
      bitnumIntr(state[1], 25, 1) |
      bitnumIntr(state[0], 25, 0)) >>>
    0

  output[4] =
    (bitnumIntr(state[1], 0, 7) |
      bitnumIntr(state[0], 0, 6) |
      bitnumIntr(state[1], 8, 5) |
      bitnumIntr(state[0], 8, 4) |
      bitnumIntr(state[1], 16, 3) |
      bitnumIntr(state[0], 16, 2) |
      bitnumIntr(state[1], 24, 1) |
      bitnumIntr(state[0], 24, 0)) >>>
    0
}

function f(state: number, key: Uint8Array): number {
  const t1 =
    (bitnumIntl(state, 31, 0) |
      ((state & 0xf0000000) >>> 1) |
      bitnumIntl(state, 4, 5) |
      bitnumIntl(state, 3, 6) |
      ((state & 0x0f000000) >>> 3) |
      bitnumIntl(state, 8, 11) |
      bitnumIntl(state, 7, 12) |
      ((state & 0x00f00000) >>> 5) |
      bitnumIntl(state, 12, 17) |
      bitnumIntl(state, 11, 18) |
      ((state & 0x000f0000) >>> 7) |
      bitnumIntl(state, 16, 23)) >>>
    0

  const t2 =
    (bitnumIntl(state, 15, 0) |
      ((state & 0x0000f000) << 15) |
      bitnumIntl(state, 20, 5) |
      bitnumIntl(state, 19, 6) |
      ((state & 0x00000f00) << 13) |
      bitnumIntl(state, 24, 11) |
      bitnumIntl(state, 23, 12) |
      ((state & 0x000000f0) << 11) |
      bitnumIntl(state, 28, 17) |
      bitnumIntl(state, 27, 18) |
      ((state & 0x0000000f) << 9) |
      bitnumIntl(state, 0, 23)) >>>
    0

  const lrg = new Uint8Array(6)
  lrg[0] = (t1 >>> 24) & 0xff
  lrg[1] = (t1 >>> 16) & 0xff
  lrg[2] = (t1 >>> 8) & 0xff
  lrg[3] = (t2 >>> 24) & 0xff
  lrg[4] = (t2 >>> 16) & 0xff
  lrg[5] = (t2 >>> 8) & 0xff
  for (let i = 0; i < 6; i += 1) lrg[i]! ^= key[i] ?? 0

  let out =
    (SBOX1[sboxBit(lrg[0]! >>> 2)]! << 28) |
    (SBOX2[sboxBit(((lrg[0]! & 0x03) << 4) | (lrg[1]! >>> 4))]! << 24) |
    (SBOX3[sboxBit(((lrg[1]! & 0x0f) << 2) | (lrg[2]! >>> 6))]! << 20) |
    (SBOX4[sboxBit(lrg[2]! & 0x3f)]! << 16) |
    (SBOX5[sboxBit(lrg[3]! >>> 2)]! << 12) |
    (SBOX6[sboxBit(((lrg[3]! & 0x03) << 4) | (lrg[4]! >>> 4))]! << 8) |
    (SBOX7[sboxBit(((lrg[4]! & 0x0f) << 2) | (lrg[5]! >>> 6))]! << 4) |
    SBOX8[sboxBit(lrg[5]! & 0x3f)]!

  out =
    (bitnumIntl(out, 15, 0) |
      bitnumIntl(out, 6, 1) |
      bitnumIntl(out, 19, 2) |
      bitnumIntl(out, 20, 3) |
      bitnumIntl(out, 28, 4) |
      bitnumIntl(out, 11, 5) |
      bitnumIntl(out, 27, 6) |
      bitnumIntl(out, 16, 7) |
      bitnumIntl(out, 0, 8) |
      bitnumIntl(out, 14, 9) |
      bitnumIntl(out, 22, 10) |
      bitnumIntl(out, 25, 11) |
      bitnumIntl(out, 4, 12) |
      bitnumIntl(out, 17, 13) |
      bitnumIntl(out, 30, 14) |
      bitnumIntl(out, 9, 15) |
      bitnumIntl(out, 1, 16) |
      bitnumIntl(out, 7, 17) |
      bitnumIntl(out, 23, 18) |
      bitnumIntl(out, 13, 19) |
      bitnumIntl(out, 31, 20) |
      bitnumIntl(out, 26, 21) |
      bitnumIntl(out, 2, 22) |
      bitnumIntl(out, 8, 23) |
      bitnumIntl(out, 18, 24) |
      bitnumIntl(out, 12, 25) |
      bitnumIntl(out, 29, 26) |
      bitnumIntl(out, 5, 27) |
      bitnumIntl(out, 21, 28) |
      bitnumIntl(out, 10, 29) |
      bitnumIntl(out, 3, 30) |
      bitnumIntl(out, 24, 31)) >>>
    0

  return out
}

function desCrypt(input: Uint8Array, output: Uint8Array, key: DesRoundKeys): void {
  const state: [number, number] = [0, 0]
  ip(state, input)
  for (let idx = 0; idx < 15; idx += 1) {
    const t = state[1]
    const round = key[idx]
    if (round === undefined) continue
    state[1] = (f(state[1], round) ^ state[0]) >>> 0
    state[0] = t
  }
  const last = key[15]
  if (last !== undefined) state[0] = (f(state[1], last) ^ state[0]) >>> 0
  invIp(state, output)
}

/** 按旧实现的三重 DES 调度解密 8 字节块。 */
export function createTripleDesDecryptor(key: Uint8Array): (block: Uint8Array) => Uint8Array {
  if (key.byteLength !== 24) throw new Error('3DES key must be 24 bytes')
  // DECRYPT 模式：schedule[0]=KS(k16, DEC)、[1]=KS(k8, ENC)、[2]=KS(k0, DEC)。
  const triple: [DesRoundKeys, DesRoundKeys, DesRoundKeys] = [
    keySchedule(key.subarray(16, 24), DECRYPT),
    keySchedule(key.subarray(8, 16), ENCRYPT),
    keySchedule(key.subarray(0, 8), DECRYPT),
  ]

  return (block: Uint8Array): Uint8Array => {
    const output = new Uint8Array(8)
    desCrypt(block, output, triple[0])
    desCrypt(output, output, triple[1])
    desCrypt(output, output, triple[2])
    return output
  }
}
