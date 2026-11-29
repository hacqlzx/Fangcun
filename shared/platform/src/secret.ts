/** 系统凭据加解密：用 safeStorage（DPAPI）保护密码，不支持时返回 null。 */

import { safeStorage } from 'electron'

/**
 * 用系统凭据保护（DPAPI）加密密码，返回可存进 JSON 的 base64。
 * 系统不支持时返回 null，调用方应当提示用户重新输入而不是落明文。
 */
export async function encryptSecret(plain: string): Promise<string | null> {
  if (!(await safeStorage.isAsyncEncryptionAvailable())) return null
  return (await safeStorage.encryptStringAsync(plain)).toString('base64')
}

/** 解密失败（换了机器 / 密文损坏 / 系统不支持）返回 null。 */
export async function decryptSecret(cipher: string): Promise<string | null> {
  if (!(await safeStorage.isAsyncEncryptionAvailable())) return null
  try {
    const { result } = await safeStorage.decryptStringAsync(Buffer.from(cipher, 'base64'))
    return result
  } catch {
    return null
  }
}
