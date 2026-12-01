/**
 * SSH / SFTP 会话：主机指纹固定校验、建连超时与只读 exec 通道。
 * 指纹不匹配直接拒绝，不回退 TOFU；状态采集复用同一套安全规则。
 */

import { readFile } from 'node:fs/promises'
import type { ServersConnection } from '@fangcun/contracts'
import { Client, type ConnectConfig, type SFTPWrapper } from 'ssh2'
import { mapSshError, ServersOperationError } from './errors'
import { describeFingerprintMismatch, matchesFingerprint } from './fingerprint'
import type { SftpFileSystem } from './fs-types'
import { createSftpFileSystem } from './sftp'

/** 连接凭据：密码登录只看 password；私钥登录看 privateKeyText 与可选口令。 */
export interface SessionCredential {
  readonly password?: string
  readonly privateKeyText?: string
  readonly passphrase?: string
}

export interface SessionOptions {
  readonly readyTimeoutMs?: number
  readonly keepaliveIntervalMs?: number
  readonly operationTimeoutMs?: number
}

export interface ExecOptions {
  readonly timeoutMs?: number
  readonly maxBytes?: number
  readonly signal?: AbortSignal
}

/** 已建立的会话：SFTP 原语 + 只读 exec 通道 + 关闭方法。 */
export interface OpenedSession {
  readonly fs: SftpFileSystem
  /** 只读状态采集用的 exec 通道；固定命令、超时与输出上限。 */
  exec(command: string, options?: ExecOptions): Promise<string>
  close(): void
}

const DEFAULT_EXEC_TIMEOUT_MS = 8_000
const DEFAULT_EXEC_MAX_BYTES = 256 * 1024

/**
 * 打开 SSH/SFTP 会话：指纹固定（主机密钥不匹配直接拒绝，不回退 TOFU），
 * 12 s 建连超时、25 s keepalive，SFTP 操作超时在存储层统一 20 s。
 */
export async function openSession(
  connection: ServersConnection,
  credential: SessionCredential,
  options: SessionOptions = {},
): Promise<OpenedSession> {
  const client = await connectClient(connection, credential, options)
  let sftp: SFTPWrapper
  try {
    sftp = await new Promise<SFTPWrapper>((resolve, reject) => {
      client.sftp((error, wrapper) => {
        if (error) reject(mapSshError(error))
        else resolve(wrapper)
      })
    })
  } catch (error) {
    client.end()
    throw error
  }

  return {
    fs: createSftpFileSystem(sftp, options.operationTimeoutMs),
    exec: (command, execOptions) => execOnClient(client, command, execOptions),
    close: () => client.end(),
  }
}

/** 读取本机私钥文本；路径由渲染层传入，内容只在主进程内使用。 */
export async function readPrivateKeyFile(path: string): Promise<string> {
  if (path.trim() === '') throw new ServersOperationError('PRIVATE_KEY_REQUIRED')
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    throw new ServersOperationError(
      'PRIVATE_KEY_READ_FAILED',
      error instanceof Error ? error.message : undefined,
    )
  }
}

/** 建连与指纹校验；状态采集复用同一套安全规则。 */
export async function connectClient(
  connection: ServersConnection,
  credential: SessionCredential,
  options: SessionOptions = {},
): Promise<Client> {
  const client = new Client()
  const readyTimeoutMs = options.readyTimeoutMs ?? 12_000
  const privateKeyAuth = connection.authMethod === 'privateKey'
  let observedFingerprint: string | null = null

  await new Promise<void>((resolve, reject) => {
    let settled = false
    let timer: ReturnType<typeof setTimeout> | null = null

    const finish = (error?: Error) => {
      if (settled) return
      settled = true
      if (timer !== null) clearTimeout(timer)
      if (error) {
        client.end()
        reject(error)
      } else {
        resolve()
      }
    }

    timer = setTimeout(() => finish(new ServersOperationError('TIMEOUT')), readyTimeoutMs + 1000)

    client.once('ready', () => finish())
    client.once('error', (error) => {
      if (
        observedFingerprint !== null &&
        !matchesFingerprint(connection.hostKeyFingerprint, observedFingerprint)
      ) {
        finish(
          new ServersOperationError(
            'HOST_KEY_MISMATCH',
            describeFingerprintMismatch(observedFingerprint),
          ),
        )
        return
      }
      const mapped = mapSshError(error)
      if (privateKeyAuth && mapped.code === 'AUTH_FAILED') {
        finish(
          new ServersOperationError('AUTH_FAILED', '私钥被服务器拒绝，请确认账号已添加对应公钥。'),
        )
        return
      }
      finish(mapped)
    })

    const config: ConnectConfig = {
      host: connection.host,
      port: connection.port,
      username: connection.username,
      readyTimeout: readyTimeoutMs,
      keepaliveInterval: options.keepaliveIntervalMs ?? 25_000,
      hostHash: 'sha256',
      hostVerifier: ((key: string) => {
        observedFingerprint = key
        return matchesFingerprint(connection.hostKeyFingerprint, key)
      }) as NonNullable<ConnectConfig['hostVerifier']>,
    }
    if (privateKeyAuth) {
      if (credential.privateKeyText === undefined) {
        client.end()
        throw new ServersOperationError('PRIVATE_KEY_REQUIRED')
      }
      config.privateKey = credential.privateKeyText
      if (credential.passphrase !== undefined && credential.passphrase !== '') {
        config.passphrase = credential.passphrase
      }
    } else {
      config.password = credential.password ?? ''
    }
    try {
      client.connect(config)
    } catch (error) {
      // ssh2 解析私钥失败时可能直接同步抛出，统一转成稳定错误码。
      finish(mapSshError(error))
    }
  })

  return client
}

/**
 * 在已建立的连接上执行一次固定命令。超时、取消或输出超限都会销毁通道；
 * 非零退出码不抛出，由解析器按 stdout 是否完整决定展示「不可用」。
 */
export function execOnClient(
  client: Client,
  command: string,
  options: ExecOptions = {},
): Promise<string> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_EXEC_TIMEOUT_MS
  const maxBytes = options.maxBytes ?? DEFAULT_EXEC_MAX_BYTES

  return new Promise<string>((resolve, reject) => {
    let settled = false
    let timer: ReturnType<typeof setTimeout> | null = null
    let stream: { destroy(): void } | null = null

    const cleanup = () => {
      if (timer !== null) clearTimeout(timer)
      options.signal?.removeEventListener('abort', onAbort)
    }
    const finish = (error: Error | null, output?: string) => {
      if (settled) return
      settled = true
      cleanup()
      if (error !== null) {
        stream?.destroy()
        reject(error)
      } else {
        resolve(output ?? '')
      }
    }
    const onAbort = () => finish(new ServersOperationError('CANCELLED'))

    if (options.signal?.aborted) {
      finish(new ServersOperationError('CANCELLED'))
      return
    }
    options.signal?.addEventListener('abort', onAbort, { once: true })
    timer = setTimeout(() => finish(new ServersOperationError('TIMEOUT')), timeoutMs)

    client.exec(command, (error, channel) => {
      if (error) {
        finish(mapSshError(error))
        return
      }
      stream = channel
      const chunks: Buffer[] = []
      let bytes = 0

      channel.on('data', (chunk: Buffer) => {
        bytes += chunk.length
        if (bytes > maxBytes) {
          finish(new ServersOperationError('TOO_LARGE', '状态命令输出超过上限。'))
          return
        }
        chunks.push(Buffer.from(chunk))
      })
      channel.stderr.on('data', () => {
        // 只读状态命令的 stderr 不参与展示；避免把远端错误路径带进渲染层。
      })
      channel.once('close', () => finish(null, Buffer.concat(chunks).toString('utf8')))
      channel.once('error', (channelError: Error) => finish(mapSshError(channelError)))
    })
  })
}
