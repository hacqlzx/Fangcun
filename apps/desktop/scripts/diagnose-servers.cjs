#!/usr/bin/env node
/**
 * 服务器连接诊断（一次性脚本，不参与打包）：
 *   pnpm --filter @fangcun/desktop diagnose:servers
 *
 * 用途：在你本机用应用已保存的 safeStorage 密码，分别测试 SSH exec 与 SFTP，
 * 判断「状态概览不可用」是不是因为账号只开了 SFTP / 服务器拒绝 exec。
 * 输出只包含主机、用户名与命令结果，不打印密码。
 */
const { readFile } = require('node:fs/promises')
const { join } = require('node:path')
const { app, safeStorage } = require('electron')
const { Client } = require('ssh2')

// safeStorage 的密钥在应用自己的 userData 下；切到与应用一致的路径，
// 否则会新建一把密钥并解不开已保存的密码。
app.setPath(
  'userData',
  join(process.env.LOCALAPPDATA || app.getPath('appData'), 'Fangcun', 'electron'),
)

const PREFIX = 'SHA256:'
const HEX_SHA256 = /^[0-9a-f]{64}$/i
const BASE64_BODY = /^[A-Za-z0-9+/]{43}=?$/

const COMMANDS = [
  'uname -srm',
  'cat /proc/stat',
  'cat /proc/meminfo',
  'cat /proc/loadavg',
  'cat /proc/uptime',
  'cat /proc/net/dev',
  'cat /etc/os-release',
  'nproc',
  'ps -e --no-headers | wc -l',
  'who | wc -l',
]

function trimPadding(value) {
  return value.replace(/=+$/, '')
}

function normalizeFingerprint(value) {
  const raw = String(value || '').trim()
  if (HEX_SHA256.test(raw)) return `${PREFIX}${trimPadding(Buffer.from(raw, 'hex').toString('base64'))}`
  const body = raw.startsWith(PREFIX) ? raw.slice(PREFIX.length) : raw
  if (!BASE64_BODY.test(body) || trimPadding(body).length !== 43) return null
  return `${PREFIX}${trimPadding(body)}`
}

function matchesFingerprint(stored, observed) {
  const left = normalizeFingerprint(stored)
  const right = normalizeFingerprint(observed)
  return left !== null && right !== null && left === right
}

function configPath() {
  const base = process.env.LOCALAPPDATA || app.getPath('appData')
  return join(base, 'PersonalToolbox')
}

async function readConfig() {
  const dir = configPath()
  for (const name of ['servers.local.json', 'storage.local.json']) {
    try {
      const raw = await readFile(join(dir, name), 'utf8')
      return { name, value: JSON.parse(raw) }
    } catch (error) {
      if (error && error.code === 'ENOENT') continue
      throw error
    }
  }
  return null
}

function profilesOf(value) {
  if (!value || typeof value !== 'object') return []
  if (Array.isArray(value.Profiles)) {
    return value.Profiles.map((profile) => ({
      name: profile.Name || profile.Name === '' ? profile.Name : profile.Id,
      connection: profile.Connection,
      protectedPassword: profile.ProtectedPassword,
      scheme: profile.PasswordScheme,
      statusEnabled: profile.StatusEnabled !== false,
    }))
  }
  if (value.Connection) {
    return [
      {
        name: '旧单连接',
        connection: value.Connection,
        protectedPassword: '',
        scheme: undefined,
        statusEnabled: true,
      },
    ]
  }
  return []
}

async function decryptPassword(profile) {
  if (
    profile.scheme !== 'safeStorage-v1' ||
    typeof profile.protectedPassword !== 'string' ||
    profile.protectedPassword === ''
  ) {
    return { password: '', reason: '没有可解密的 safeStorage 密码，请在应用里重新输入并保存一次密码。' }
  }
  if (!(await safeStorage.isAsyncEncryptionAvailable())) {
    return { password: '', reason: '系统 safeStorage 不可用。' }
  }
  try {
    const { result } = await safeStorage.decryptStringAsync(
      Buffer.from(profile.protectedPassword, 'base64'),
    )
    return { password: result, reason: null }
  } catch (error) {
    return { password: '', reason: `密码解密失败：${error instanceof Error ? error.message : error}` }
  }
}

function runExec(client, command) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ ok: false, error: 'timeout 8s' }), 8000)
    client.exec(command, (error, stream) => {
      if (error) {
        clearTimeout(timer)
        resolve({ ok: false, error: error.message })
        return
      }
      let stdout = ''
      let stderr = ''
      stream.on('data', (chunk) => {
        if (stdout.length < 1200) stdout += chunk.toString('utf8')
      })
      stream.stderr.on('data', (chunk) => {
        if (stderr.length < 1200) stderr += chunk.toString('utf8')
      })
      stream.once('close', (code) => {
        clearTimeout(timer)
        resolve({
          ok: code === 0,
          code,
          stdout: stdout.trim().slice(0, 300),
          stderr: stderr.trim().slice(0, 300),
        })
      })
      stream.once('error', (streamError) => {
        clearTimeout(timer)
        resolve({ ok: false, error: streamError.message })
      })
    })
  })
}

function openSftp(client) {
  return new Promise((resolve) => {
    client.sftp((error, sftp) => {
      if (error) {
        resolve({ ok: false, error: error.message })
        return
      }
      const statvfs = sftp.ext_openssh_statvfs
      if (typeof statvfs !== 'function') {
        resolve({ ok: true, sftp, statvfs: null })
        return
      }
      statvfs.call(sftp, '/', (statError, info) => {
        resolve({
          ok: true,
          sftp,
          statvfs: statError
            ? { error: statError.message }
            : {
                totalBytes: info.f_bsize * info.f_blocks,
                availableBytes: info.f_bsize * info.f_bavail,
              },
        })
      })
    })
  })
}

function connect(connection, password) {
  return new Promise((resolve, reject) => {
    const client = new Client()
    let observed = null
    const timer = setTimeout(() => {
      client.end()
      reject(new Error('连接超时 10s'))
    }, 10000)
    client.once('ready', () => {
      clearTimeout(timer)
      resolve(client)
    })
    client.once('error', (error) => {
      clearTimeout(timer)
      reject(new Error(observed ? `${error.message}（实际指纹 ${normalizeFingerprint(observed) ?? observed}）` : error.message))
    })
    client.connect({
      host: connection.Host || connection.host,
      port: connection.Port || connection.port || 22,
      username: connection.Username || connection.username,
      password,
      readyTimeout: 8000,
      keepaliveInterval: 20000,
      hostHash: 'sha256',
      hostVerifier: (key) => {
        observed = key
        return matchesFingerprint(
          connection.HostKeyFingerprint || connection.hostKeyFingerprint,
          key,
        )
      },
    })
  })
}

async function diagnose(profile) {
  const connection = profile.connection || {}
  const host = connection.Host || connection.host || '(未配置)'
  const username = connection.Username || connection.username || ''
  console.log(`\n=== ${profile.name || username} · ${username}@${host} ===`)
  console.log(`状态开关: ${profile.statusEnabled ? '开' : '关'}`)
  if (!connection.Host && !connection.host) {
    console.log('缺少主机地址，跳过。')
    return
  }
  const decrypted = await decryptPassword(profile)
  if (decrypted.password === '') {
    console.log(`无法取得密码：${decrypted.reason}`)
    return
  }

  let client
  try {
    client = await connect(connection, decrypted.password)
    console.log('SSH 连接: ok')
  } catch (error) {
    console.log(`SSH 连接: 失败 · ${error instanceof Error ? error.message : error}`)
    return
  }

  try {
    const sftp = await openSftp(client)
    console.log(
      sftp.ok
        ? `SFTP 子系统: ok${sftp.statvfs === null ? '（无 statvfs 扩展）' : sftp.statvfs.error ? ` · statvfs 失败：${sftp.statvfs.error}` : ' · statvfs ok'}`
        : `SFTP 子系统: 失败 · ${sftp.error}`,
    )
    sftp.sftp?.end?.()
  } catch (error) {
    console.log(`SFTP 子系统: 失败 · ${error instanceof Error ? error.message : error}`)
  }

  const first = await runExec(client, COMMANDS[0])
  if (!first.ok) {
    console.log(`SSH exec: 失败 · ${first.error || first.stderr || `退出码 ${first.code}`}`)
    console.log('结论：该账号无法执行状态命令（常见于只开 SFTP / ForceCommand internal-sftp）。')
    console.log('文件功能可以继续使用；如需状态概览，请换一个允许 shell 的 SSH 账号。')
  } else {
    console.log(`SSH exec: ok · ${first.stdout}`)
    for (const command of COMMANDS.slice(1)) {
      const result = await runExec(client, command)
      console.log(
        result.ok
          ? `  ${command}: ok`
          : `  ${command}: 失败 · ${result.error || result.stderr || `退出码 ${result.code}`}`,
      )
    }
    console.log('结论：服务器允许状态采集，状态概览应可用。')
  }
  client.end()
}

app.whenReady().then(async () => {
  const config = await readConfig()
  if (config === null) {
    console.log('没有找到 servers.local.json / storage.local.json。先在应用里添加服务器并保存密码。')
    app.quit()
    return
  }
  console.log(`读取配置：${config.name}（${configPath()}）`)
  const profiles = profilesOf(config.value)
  if (profiles.length === 0) {
    console.log('配置里没有服务器。')
    app.quit()
    return
  }
  for (const profile of profiles) {
    try {
      await diagnose(profile)
    } catch (error) {
      console.log(`诊断异常：${error instanceof Error ? error.message : error}`)
    }
  }
  app.quit()
})
