# 工具图标

这四个 SVG 直接取自旧仓库 `PersonalToolbox` 的 `features/*/assets`（64×64 圆角方块 + 深色线稿），
迁移功能时同一份图继续用在工具页里，保证两代界面是同一套视觉。

| 文件 | 来源 |
|---|---|
| `wallpaper.svg` | `features/MusicWallpaper/assets/wallpaper.svg` |
| `files.svg` | `features/FileStorage/assets/storage.svg` |
| `phone.svg` | `features/PhoneControl/assets/phone.svg` |
| `pi.svg` | `features/RaspberryPi/assets/raspberrypi.svg` |

改图标时改这里的源文件即可；Vite 会在打包时内联成 data URL，CSP 已允许 `img-src 'self' data:`。
