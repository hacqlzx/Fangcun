const { version: electronVersion } = require('electron/package.json')
const rootPackage = require('../../package.json')

// 国内直连 GitHub 下载 winCodeSign 等构建二进制会超时（600s），默认走 npmmirror；
// 外部环境需要时用同名环境变量覆盖即可。
process.env.ELECTRON_MIRROR ??= 'https://npmmirror.com/mirrors/electron/'
process.env.ELECTRON_BUILDER_BINARIES_MIRROR ??=
  'https://npmmirror.com/mirrors/electron-builder-binaries/'

let enabledFeatures = ['pi', 'files', 'phone', 'wallpaper']
try {
  enabledFeatures = require('./features.generated.json').features
} catch {
  // 直接跑 electron-builder 而没有先生成清单时，退回全部功能。
}

/**
 * electron-builder 读不到 pnpm catalog 的版本号，这里直接从已安装的 electron 取；
 * 产品版本从根 package.json 注入，避免 apps/desktop 再维护一份。
 * @type {import('electron-builder').Configuration}
 */
module.exports = {
  appId: 'dev.fangcun.toolbox',
  productName: '方寸',
  electronVersion,
  extraMetadata: { version: rootPackage.version },
  directories: {
    output: '../../dist/desktop',
  },
  files: ['out/**', 'package.json'],
  // 只带当前启用功能需要的资源：品牌图标常驻，手机带 android，壁纸带 native。
  extraResources: [
    { from: 'resources/branding', to: 'branding' },
    ...(enabledFeatures.includes('phone') ? [{ from: 'resources/android', to: 'android' }] : []),
    ...(enabledFeatures.includes('wallpaper') ? [{ from: 'resources/native', to: 'native' }] : []),
  ],
  asar: true,
  win: {
    target: [{ target: 'nsis', arch: ['x64'] }],
    icon: 'resources/branding/fangcun.ico',
  },
  nsis: {
    oneClick: false,
    perMachine: false,
    allowToChangeInstallationDirectory: true,
    shortcutName: '方寸',
    installerIcon: 'resources/branding/fangcun.ico',
    uninstallerIcon: 'resources/branding/fangcun.ico',
  },
}
