import type { ServersConnection } from '@fangcun/contracts'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ServersService } from '../service'
import type { OpenedSession } from '../session'
import { openSession, readPrivateKeyFile } from '../session'
import type { SettingsIo } from '../settings'

vi.mock('electron', () => ({ dialog: {} }))
vi.mock('@fangcun/platform', () => ({
  configPath: (fileName: string) => `/fake/${fileName}`,
  decryptSecret: async (cipher: string) => (cipher.startsWith('enc:') ? cipher.slice(4) : null),
  encryptSecret: async (plain: string) => `enc:${plain}`,
  log: () => undefined,
}))
vi.mock('@fangcun/ipc/main', () => ({ emit: () => undefined }))
vi.mock('../session', () => ({ openSession: vi.fn(), readPrivateKeyFile: vi.fn() }))

const SETTINGS_PATH = '/fake/servers.local.json'
const LEGACY_PATH = '/fake/storage.local.json'

interface FakeSession {
  closed: boolean
  fs: { statvfs: () => Promise<null> }
  exec: () => Promise<string>
  close: () => void
}

const sessions: FakeSession[] = []
const openMock = vi.mocked(openSession)
const readKeyMock = vi.mocked(readPrivateKeyFile)

function connection(host: string): ServersConnection {
  return {
    host,
    port: 22,
    username: 'root',
    rootPath: '/root',
    hostKeyFingerprint: 'SHA256:8S15UrwqEmpDHH0R7HgIDGa4ZduZ5maA9dhPca3dxk8',
  }
}

function createIo(): SettingsIo {
  const files = new Map<string, string>()
  return {
    readFile: async (path) => files.get(path) ?? null,
    writeFile: async (path, content) => {
      files.set(path, content)
    },
    encrypt: async (plain) => `enc:${plain}`,
    decrypt: async (cipher) => (cipher.startsWith('enc:') ? cipher.slice(4) : null),
  }
}

async function createService(): Promise<ServersService> {
  const service = new ServersService({
    io: createIo(),
    settingsPath: SETTINGS_PATH,
    legacySettingsPath: LEGACY_PATH,
  })
  await service.init()
  return service
}

async function addProfile(service: ServersService, name: string, host: string): Promise<string> {
  const result = await service.saveProfile({
    profileId: null,
    name,
    connection: connection(host),
    password: `${name}-password`,
    rememberPassword: true,
    statusEnabled: false,
  })
  if (!result.ok) throw new Error('保存测试配置失败')
  const profile = result.value.profiles.find((item) => item.name === name)
  if (profile === undefined) throw new Error('没有找到刚保存的测试配置')
  return profile.id
}

beforeEach(() => {
  sessions.length = 0
  openMock.mockReset()
  readKeyMock.mockReset()
  readKeyMock.mockResolvedValue('PRIVATE-KEY-TEXT')
  openMock.mockImplementation(async () => {
    const session: FakeSession = {
      closed: false,
      fs: { statvfs: async () => null },
      exec: async () => '',
      close() {
        session.closed = true
      },
    }
    sessions.push(session)
    return session as unknown as OpenedSession
  })
})

describe('ServersService 多连接', () => {
  it('切换服务器只改活动项，不关闭其他连接', async () => {
    const service = await createService()
    const first = await addProfile(service, 'A', '10.0.0.1')
    const second = await addProfile(service, 'B', '10.0.0.2')

    await service.connect({ profileId: first })
    await service.connect({ profileId: second })

    expect(sessions).toHaveLength(2)
    expect(sessions[0]?.closed).toBe(false)
    expect(sessions[1]?.closed).toBe(false)
    expect(service.getState()).toMatchObject({
      connected: true,
      activeServerId: second,
      rootLabel: '/root',
    })
    expect(service.getState().connections?.map((item) => item.serverId)).toEqual([first, second])

    const switched = service.setActive(first)
    expect(switched).toMatchObject({ connected: true, activeServerId: first, rootLabel: '/root' })
    expect(switched.connections).toHaveLength(2)
    expect(sessions[0]?.closed).toBe(false)
    expect(sessions[1]?.closed).toBe(false)

    await service.disconnect()
    expect(sessions[0]?.closed).toBe(true)
    expect(sessions[1]?.closed).toBe(false)
    expect(service.getState()).toMatchObject({ connected: false, activeServerId: first })
    expect(service.getState().connections?.map((item) => item.serverId)).toEqual([second])

    expect(service.setActive(second)).toMatchObject({
      connected: true,
      activeServerId: second,
      rootLabel: '/root',
    })
    expect(sessions[1]?.closed).toBe(false)
    service.dispose()
  })

  it('切到未连接的服务器不影响已有连接，dispose 统一关闭', async () => {
    const service = await createService()
    const first = await addProfile(service, 'A', '10.0.0.1')
    const second = await addProfile(service, 'B', '10.0.0.2')
    const idle = await addProfile(service, 'C', '10.0.0.3')

    await service.connect({ profileId: first })
    await service.connect({ profileId: second })

    const switchedToIdle = service.setActive(idle)
    expect(switchedToIdle).toMatchObject({ connected: false, activeServerId: idle })
    expect(switchedToIdle.connections?.map((item) => item.serverId)).toEqual([first, second])
    expect(sessions[0]?.closed).toBe(false)
    expect(sessions[1]?.closed).toBe(false)

    service.dispose()
    expect(sessions.every((session) => session.closed)).toBe(true)
  })

  it('私钥登录读取本地私钥并把口令交给会话，不传密码', async () => {
    const service = await createService()
    const saved = await service.saveProfile({
      profileId: null,
      name: 'key-profile',
      connection: {
        ...connection('10.0.0.9'),
        authMethod: 'privateKey',
        privateKeyPath: 'C:/keys/id_ed25519',
      },
      passphrase: 'key-secret',
      rememberPassword: true,
      statusEnabled: false,
    })
    if (!saved.ok) throw new Error('保存私钥配置失败')
    const profileId = saved.value.lastProfileId ?? ''

    const result = await service.connect({ profileId })
    expect(result.ok).toBe(true)
    expect(readKeyMock).toHaveBeenCalledWith('C:/keys/id_ed25519')
    expect(openMock).toHaveBeenCalledWith(
      expect.objectContaining({ authMethod: 'privateKey' }),
      { privateKeyText: 'PRIVATE-KEY-TEXT', passphrase: 'key-secret' },
      undefined,
    )
    service.dispose()
  })

  it('连接新服务器失败时保留原来的后台连接', async () => {
    const service = await createService()
    const first = await addProfile(service, 'A', '10.0.0.1')
    const second = await addProfile(service, 'B', '10.0.0.2')

    await service.connect({ profileId: first })
    openMock.mockRejectedValueOnce(new Error('boom'))
    const failed = await service.connect({ profileId: second })

    expect(failed.ok).toBe(false)
    expect(sessions).toHaveLength(1)
    expect(sessions[0]?.closed).toBe(false)
    expect(service.getState()).toMatchObject({ connected: false, activeServerId: second })
    expect(service.getState().connections?.map((item) => item.serverId)).toEqual([first])

    expect(service.setActive(first)).toMatchObject({
      connected: true,
      activeServerId: first,
    })
    service.dispose()
  })
})
