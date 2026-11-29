# Android 投屏运行时

随包投屏所需的三个组件，`@fangcun/platform` 的 `resolveResource('android')` 与
`features/phone/src/main/runtime.ts` 会按这里的文件名探测：

| 文件 | 版本 | 用途 | 许可 |
|---|---|---|---|
| `adb.exe` | Android SDK Platform-Tools 37.0.1 | 设备发现、`push` / `forward` / `shell` | Apache-2.0（AOSP notice） |
| `AdbWinApi.dll` / `AdbWinUsbApi.dll` | 同上 | adb 的 Windows USB 后端 | Apache-2.0 |
| `scrcpy-server` | scrcpy 5.0.1 | 设备端 MediaCodec 编码 + 控制通道 | Apache-2.0（见 `LICENSE.txt`） |

来源：旧仓库 `PersonalToolbox/features/PhoneControl/vendor/scrcpy/win-x64`
（官方 scrcpy 5.0.1 Windows x64 发行包 + Android platform-tools）。文件未做修改。

说明：

- 客户端不再需要 `scrcpy.exe`（视频由渲染进程的 WebCodecs 解码，音频由独立 server
  进程输出 Opus，再经 WebCodecs AudioDecoder + Web Audio 播放）。
- 服务端版本必须与 `features/phone/src/main/protocol.ts` 的 `SCRCPY_SERVER_VERSION`
  完全一致；升级 server 时同步升级协议解析与回归用例。
- 开发态可用 `FCAN_PHONE_ADB`、`FCAN_SCRCPY_SERVER`、`FCAN_SCRCPY_RUNTIME` 覆盖探测路径。
