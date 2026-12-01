import type { ServersProfileSaveInput } from '@fangcun/contracts'
import { describe, expect, it } from 'vitest'
import {
  deleteProfile,
  loadSettings,
  resolveProfileCredential,
  SETTINGS_FILE,
  ServersSettingsError,
  type SettingsIo,
  saveProfile,
  saveSettings,
} from '../settings'

const PATH = `C:/fake/${SETTINGS_FILE}`

function createIo(initial?: string): { io: SettingsIo; files: Map<string, string> } {
  const files = new Map<string, string>()
  if (initial !== undefined) files.set(PATH, initial)
  const io: SettingsIo = {
    readFile: async (path) => files.get(path) ?? null,
    writeFile: async (path, content) => {
      files.set(path, content)
    },
    encrypt: async (plain) => Buffer.from(`enc:${plain}`).toString('base64'),
    decrypt: async (cipher) => {
      const raw = Buffer.from(cipher, 'base64').toString('utf8')
      return raw.startsWith('enc:') ? raw.slice(4) : null
    },
  }
  return { io, files }
}

const connection = {
  host: '192.168.1.7',
  port: 22,
  username: 'pi',
  rootPath: '/home/pi/ToolboxStorage',
  hostKeyFingerprint: 'SHA256:8S15UrwqEmpDHH0R7HgIDGa4ZduZ5maA9dhPca3dxk8',
}

const saveInput: ServersProfileSaveInput = {
  profileId: null,
  connection,
  password: 'secret',
  rememberPassword: true,
  statusEnabled: true,
}

describe('loadSettings', () => {
  it('文件缺失 → 空列表（不硬编码默认连接）', async () => {
    const { io } = createIo()
    const loaded = await loadSettings(io, PATH)
    expect(loaded.view.profiles).toEqual([])
    expect(loaded.view.lastProfileId).toBeNull()
    expect(loaded.view.migrated).toBe(false)
  })

  it('旧单连接格式自动迁移，保留指纹并标记 DPAPI 密文', async () => {
    const legacy = JSON.stringify({
      Connection: {
        Host: '192.168.1.7',
        Port: 22,
        Username: 'pi',
        RootPath: '/home/pi/ToolboxStorage',
        HostKeyFingerprint: 'SHA256:abc',
      },
      EncryptedPassword: 'DPAPI-CIPHER',
    })
    const { io } = createIo(legacy)
    const loaded = await loadSettings(io, PATH)

    expect(loaded.view.migrated).toBe(true)
    expect(loaded.view.profiles).toHaveLength(1)
    const profile = loaded.view.profiles[0]
    expect(profile?.name).toBe('pi@192.168.1.7')
    expect(profile?.connection.hostKeyFingerprint).toBe('SHA256:abc')
    expect(profile?.hasLegacyPassword).toBe(true)
    expect(profile?.hasSavedPassword).toBe(false)
    expect(loaded.view.lastProfileId).toBe(profile?.id)
  })

  it('损坏 JSON → CONFIG_READ_FAILED；无法识别结构 → CONFIG_INVALID', async () => {
    const broken = createIo('{ not json')
    await expect(loadSettings(broken.io, PATH)).rejects.toMatchObject({
      code: 'CONFIG_READ_FAILED',
    })

    const unknown = createIo(JSON.stringify({ hello: 'world' }))
    await expect(loadSettings(unknown.io, PATH)).rejects.toBeInstanceOf(ServersSettingsError)
    await expect(loadSettings(unknown.io, PATH)).rejects.toMatchObject({ code: 'CONFIG_INVALID' })
  })

  it('LastProfileId 缺失时回退第一个配置', async () => {
    const document = JSON.stringify({
      Profiles: [
        {
          Id: 'a'.repeat(32),
          Name: 'A',
          Connection: {
            Host: 'h1',
            Port: 22,
            Username: 'u1',
            RootPath: '/srv/a',
            HostKeyFingerprint: 'SHA256:a',
          },
        },
        {
          Id: 'b'.repeat(32),
          Name: 'B',
          Connection: {
            Host: 'h2',
            Port: 22,
            Username: 'u2',
            RootPath: '/srv/b',
            HostKeyFingerprint: 'SHA256:b',
          },
        },
      ],
    })
    const { io } = createIo(document)
    const loaded = await loadSettings(io, PATH)
    expect(loaded.view.lastProfileId).toBe('a'.repeat(32))
  })
})

describe('saveProfile', () => {
  it('新建配置：生成 32 位 id、默认名称 user@host、密码加密落盘', async () => {
    const { io, files } = createIo()
    const { document, profileId, view } = await saveProfile(io, { Profiles: [] }, saveInput)

    expect(profileId).toMatch(/^[0-9a-f]{32}$/)
    expect(view.profiles).toHaveLength(1)
    expect(view.profiles[0]?.hasSavedPassword).toBe(true)
    expect(view.lastProfileId).toBe(profileId)

    await saveSettings(io, PATH, document)
    const raw = files.get(PATH) ?? ''
    expect(raw).not.toContain('secret')
    expect(raw).toContain('ProtectedPassword')
    expect(JSON.parse(raw).Profiles[0].Name).toBe('pi@192.168.1.7')
  })

  it('取消记住密码 → 不写 ProtectedPassword，旧 DPAPI 字段也被清掉', async () => {
    const { io } = createIo()
    const legacyDocument = {
      Profiles: [
        {
          Id: 'c'.repeat(32),
          Name: '旧配置',
          Connection: {
            Host: 'h',
            Port: 22,
            Username: 'u',
            RootPath: '/srv',
            HostKeyFingerprint: 'SHA256:x',
          },
          EncryptedPassword: 'DPAPI-CIPHER',
        },
      ],
      LastProfileId: 'c'.repeat(32),
    }

    const { document } = await saveProfile(io, legacyDocument, {
      profileId: 'c'.repeat(32),
      connection,
      rememberPassword: false,
      statusEnabled: true,
    })
    const profile = document.Profiles[0]
    expect(profile?.ProtectedPassword).toBeUndefined()
    expect(profile?.EncryptedPassword).toBeUndefined()
  })

  it('已有 safeStorage 密码时，不重输也能继续记住', async () => {
    const { io } = createIo()
    const first = await saveProfile(io, { Profiles: [] }, saveInput)
    const second = await saveProfile(io, first.document, {
      profileId: first.profileId,
      connection,
      rememberPassword: true,
      statusEnabled: true,
    })
    const profile = second.document.Profiles[0]
    expect(profile?.PasswordScheme).toBe('safeStorage-v1')
    expect(await io.decrypt(profile?.ProtectedPassword ?? '')).toBe('secret')
  })

  it('允许 / 作为整个文件系统的根目录', async () => {
    const { io } = createIo()
    const saved = await saveProfile(
      io,
      { Profiles: [] },
      {
        ...saveInput,
        connection: { ...connection, rootPath: '/' },
      },
    )
    expect(saved.document.Profiles[0]?.Connection.RootPath).toBe('/')
  })

  it('拒绝非法连接参数', async () => {
    const { io } = createIo()
    await expect(
      saveProfile(
        io,
        { Profiles: [] },
        { ...saveInput, connection: { ...connection, rootPath: 'relative/path' } },
      ),
    ).rejects.toMatchObject({ code: 'PATH_INVALID' })

    await expect(
      saveProfile(
        io,
        { Profiles: [] },
        {
          ...saveInput,
          connection: { ...connection, hostKeyFingerprint: 'md5:abc' },
        },
      ),
    ).rejects.toMatchObject({ code: 'CONFIG_INVALID' })
  })

  it('私钥登录：保存路径与口令，口令加密且不写密码', async () => {
    const { io, files } = createIo()
    const input: ServersProfileSaveInput = {
      profileId: null,
      connection: {
        ...connection,
        authMethod: 'privateKey',
        privateKeyPath: 'C:/keys/id_ed25519',
      },
      passphrase: 'key-secret',
      rememberPassword: true,
      statusEnabled: true,
    }
    const saved = await saveProfile(io, { Profiles: [] }, input)
    const profile = saved.view.profiles[0]
    expect(profile?.connection.authMethod).toBe('privateKey')
    expect(profile?.connection.privateKeyPath).toBe('C:/keys/id_ed25519')
    expect(profile?.hasSavedPassphrase).toBe(true)
    expect(profile?.hasSavedPassword).toBe(false)

    await saveSettings(io, PATH, saved.document)
    const raw = files.get(PATH) ?? ''
    expect(raw).not.toContain('key-secret')
    expect(raw).toContain('ProtectedPassphrase')
    expect(raw).not.toContain('ProtectedPassword')

    expect(await resolveProfileCredential(io, saved.document, saved.profileId)).toEqual({
      password: '',
      passphrase: 'key-secret',
    })
  })

  it('私钥登录缺少私钥路径 → PRIVATE_KEY_REQUIRED', async () => {
    const { io } = createIo()
    await expect(
      saveProfile(
        io,
        { Profiles: [] },
        { ...saveInput, connection: { ...connection, authMethod: 'privateKey' } },
      ),
    ).rejects.toMatchObject({ code: 'PRIVATE_KEY_REQUIRED' })
  })

  it('切换认证方式会清掉另一侧的密文', async () => {
    const { io } = createIo()
    const passwordProfile = await saveProfile(io, { Profiles: [] }, saveInput)
    const switched = await saveProfile(io, passwordProfile.document, {
      profileId: passwordProfile.profileId,
      connection: { ...connection, authMethod: 'privateKey', privateKeyPath: 'C:/keys/id_rsa' },
      passphrase: 'key-secret',
      rememberPassword: true,
      statusEnabled: true,
    })
    const profile = switched.document.Profiles[0]
    expect(profile?.ProtectedPassword).toBeUndefined()
    expect(await io.decrypt(profile?.ProtectedPassphrase ?? '')).toBe('key-secret')
  })
})

describe('deleteProfile', () => {
  it('删除后 LastProfileId 清空，剩余配置保留', async () => {
    const { io } = createIo()
    const first = await saveProfile(io, { Profiles: [] }, saveInput)
    const second = await saveProfile(io, first.document, {
      ...saveInput,
      connection: { ...connection, username: 'pi2' },
    })

    const next = deleteProfile(second.document, second.profileId)
    expect(next.Profiles).toHaveLength(1)
    expect(next.LastProfileId).toBeUndefined()

    const { io: io2 } = createIo()
    const view = await saveSettings(io2, PATH, next)
    expect(view.profiles).toHaveLength(1)
    expect(view.lastProfileId).toBe(first.profileId)
  })

  it('删除最后一台服务器后目录为空', async () => {
    const { io } = createIo()
    const only = await saveProfile(io, { Profiles: [] }, saveInput)

    const next = deleteProfile(only.document, only.profileId)
    expect(next.Profiles).toEqual([])
    expect(next.LastProfileId).toBeUndefined()
  })
})
