/** 密码生成：安全随机源由调用方注入，便于主进程使用 crypto.randomInt、单测使用固定序列。 */

import type { VaultGenerateInput } from '@fangcun/contracts'

const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const LOWER = 'abcdefghijklmnopqrstuvwxyz'
const DIGITS = '0123456789'
const SYMBOLS = '!@#$%^&*()-_=+[]{};:,.?/'
const AMBIGUOUS = new Set(['0', 'O', '1', 'l', 'I'])

/** 返回 [0, max) 的整数；主进程传 crypto.randomInt，单测传确定性序列。 */
export type RandomInt = (maxExclusive: number) => number

function filterPool(pool: string, avoidAmbiguous: boolean): string {
  return avoidAmbiguous ? [...pool].filter((char) => !AMBIGUOUS.has(char)).join('') : pool
}

/** 生成密码：每个勾选类别至少一个，使用 Fisher-Yates 洗牌，避免取模偏差。 */
export function generatePassword(input: VaultGenerateInput, randomInt: RandomInt): string {
  const pools: string[] = []
  if (input.upper) pools.push(filterPool(UPPER, input.avoidAmbiguous))
  if (input.lower) pools.push(filterPool(LOWER, input.avoidAmbiguous))
  if (input.digits) pools.push(filterPool(DIGITS, input.avoidAmbiguous))
  if (input.symbols) pools.push(SYMBOLS)

  if (pools.length === 0) pools.push(filterPool(LOWER, input.avoidAmbiguous), DIGITS)
  const combined = pools.join('')
  const length = Math.max(12, Math.min(64, input.length))
  const chars: string[] = []

  for (const pool of pools) {
    if (chars.length >= length || pool === '') continue
    chars.push(pool[randomInt(pool.length)] ?? '')
  }

  while (chars.length < length) {
    chars.push(combined[randomInt(combined.length)] ?? '')
  }

  for (let index = chars.length - 1; index > 0; index -= 1) {
    const swap = randomInt(index + 1)
    const current = chars[index]
    chars[index] = chars[swap] ?? ''
    chars[swap] = current ?? ''
  }

  return chars.join('')
}
