import { describe, expect, it } from 'vitest'
import { generatePassword } from '../generator'

function sequenceRandom(values: readonly number[]) {
  let index = 0
  return (max: number) => {
    const value = values[index % values.length] ?? 0
    index += 1
    return Math.min(value, max - 1)
  }
}

const base = {
  length: 20,
  upper: true,
  lower: true,
  digits: true,
  symbols: true,
  avoidAmbiguous: true,
}

describe('generatePassword', () => {
  it('按长度生成，并包含每个勾选类别', () => {
    const password = generatePassword(base, sequenceRandom([0, 1, 2, 3, 4, 5]))
    expect(password).toHaveLength(20)
    expect(/[A-Z]/.test(password)).toBe(true)
    expect(/[a-z]/.test(password)).toBe(true)
    expect(/[0-9]/.test(password)).toBe(true)
    expect(/[^A-Za-z0-9]/.test(password)).toBe(true)
  })

  it('排除易混淆字符', () => {
    const password = generatePassword(
      { ...base, length: 64, symbols: false },
      sequenceRandom([0, 1, 2, 3, 4, 5, 6, 7]),
    )
    expect(/[0O1lI]/.test(password)).toBe(false)
  })

  it('没有勾选类别时退回小写 + 数字', () => {
    const password = generatePassword(
      { ...base, upper: false, lower: false, digits: false, symbols: false },
      sequenceRandom([0]),
    )
    expect(/[a-z]/.test(password)).toBe(true)
    expect(/[0-9]/.test(password)).toBe(true)
  })
})
