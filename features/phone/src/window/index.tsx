/** 投屏小窗入口：自绘标题栏承载画面，关闭时把会话收回工具页而不销毁。 */

import {
  channels,
  type PhoneSession,
  phoneAlwaysOnTopInputSchema,
  phoneChannels,
  phoneClosePopoutInputSchema,
  phoneNoticeSchema,
  phoneOutcomeSchema,
  phonePushFilesInputSchema,
  phonePushFilesResultSchema,
  phoneSessionSchema,
  phoneVoidOutcomeSchema,
} from '@fangcun/contracts'
import { call, listen } from '@fangcun/ipc/renderer'
import { useCallback, useEffect, useRef, useState } from 'react'
import { PhoneViewer } from '../internal/viewer'

const params = new URLSearchParams(window.location.search)
const serial = params.get('serial') ?? ''
const title = params.get('title') ?? '手机小窗'

function invokeWindow(channel: string): Promise<unknown> {
  return window.fangcun.bridge.invoke(channel)
}

function PinIcon({ pinned }: { pinned: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M12 17v5"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="1.8"
      />
      <path
        d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1z"
        fill={pinned ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.7"
      />
    </svg>
  )
}

/** 小窗：自绘 36px 标题栏 + 纯画面；关闭即收回工具页，会话不销毁。 */
export function MirrorWindow() {
  const [session, setSession] = useState<PhoneSession | null>(null)
  const [pinned, setPinned] = useState(true)
  const [maximized, setMaximized] = useState(false)
  const [toast, setToast] = useState<{ text: string; error: boolean } | null>(null)
  const toastTimer = useRef<number | null>(null)

  const showToast = useCallback((text: string, error = false) => {
    setToast({ text, error })
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), error ? 5000 : 3000)
  }, [])

  useEffect(
    () => () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current)
    },
    [],
  )

  useEffect(
    () =>
      listen(phoneChannels.sessionState, phoneSessionSchema, (next) => {
        if (next.serial === serial) setSession(next)
      }),
    [],
  )

  // 主进程的剪贴板 / 文件传输通知：小窗没有页面 toast，自己接一份。
  useEffect(
    () =>
      listen(phoneChannels.notice, phoneNoticeSchema, (notice) => {
        if (notice.serial !== undefined && notice.serial !== serial) return
        showToast(notice.message, notice.level === 'error')
      }),
    [showToast],
  )

  // 拖到标题栏等画面之外的区域也不能让窗口导航到 file://。
  useEffect(() => {
    const block = (event: DragEvent) => event.preventDefault()
    window.addEventListener('dragover', block)
    window.addEventListener('drop', block)
    return () => {
      window.removeEventListener('dragover', block)
      window.removeEventListener('drop', block)
    }
  }, [])

  const pushFiles = async (paths: readonly string[]) => {
    const accepted = paths.slice(0, 50)
    if (accepted.length < paths.length) showToast('一次最多传输 50 个文件', true)
    const result = await call(
      phoneChannels.pushFiles,
      {
        request: phonePushFilesInputSchema,
        response: phoneOutcomeSchema(phonePushFilesResultSchema),
      },
      { serial, paths: [...accepted] },
    ).catch((error: unknown) => {
      showToast(error instanceof Error ? error.message : '文件传输失败', true)
      return null
    })
    if (result !== null && !result.ok) {
      showToast(`${result.error.message}${result.error.detail ?? ''}`, true)
    }
  }

  const togglePin = async () => {
    const on = !pinned
    const result = await call(
      phoneChannels.setAlwaysOnTop,
      { request: phoneAlwaysOnTopInputSchema, response: phoneAlwaysOnTopInputSchema.shape.on },
      { serial, on },
    ).catch(() => on)
    setPinned(typeof result === 'boolean' ? result : on)
  }

  const close = async () => {
    await call(
      phoneChannels.closePopout,
      { request: phoneClosePopoutInputSchema, response: phoneVoidOutcomeSchema },
      { serial, dock: true },
    ).catch(() => undefined)
  }

  return (
    <div className="mirror-root">
      <header className="mirror-titlebar">
        <span className="mirror-device" aria-hidden="true">
          <svg width="14" height="14" viewBox="0 0 16 16" role="img" aria-label="手机">
            <title>手机</title>
            <rect x="4" y="1.5" width="8" height="13" rx="1.6" fill="none" stroke="currentColor" />
            <path d="M6.6 3.2h2.8" stroke="currentColor" strokeLinecap="round" />
          </svg>
        </span>
        <span className="mirror-title">{title}</span>
        <span className="mirror-spacer" />
        <button
          type="button"
          className={pinned ? 'mirror-btn mirror-btn-active' : 'mirror-btn'}
          title={pinned ? '取消置顶' : '置顶'}
          aria-pressed={pinned}
          onClick={() => void togglePin()}
        >
          <PinIcon pinned={pinned} />
        </button>
        <button
          type="button"
          className="mirror-btn"
          title="最小化"
          onClick={() => void invokeWindow(channels.windowMinimize)}
        >
          <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3 8h10" stroke="currentColor" strokeWidth="1.4" />
          </svg>
        </button>
        <button
          type="button"
          className="mirror-btn"
          title={maximized ? '向下还原' : '最大化'}
          onClick={() => {
            void invokeWindow(channels.windowToggleMaximize).then((value) => {
              setMaximized(value === true)
            })
          }}
        >
          {maximized ? (
            <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M4 6h6v6H4z" fill="none" stroke="currentColor" strokeWidth="1.2" />
              <path d="M6 6V4h6v6h-2" fill="none" stroke="currentColor" strokeWidth="1.2" />
            </svg>
          ) : (
            <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
              <rect
                x="3.5"
                y="3.5"
                width="9"
                height="9"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.2"
              />
            </svg>
          )}
        </button>
        <button
          type="button"
          className="mirror-btn mirror-btn-close"
          title="收回工具页"
          onClick={() => void close()}
        >
          <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.4" />
          </svg>
        </button>
      </header>
      <main className="mirror-body">
        <PhoneViewer
          serial={serial}
          kind="popout"
          active
          session={session}
          onSession={setSession}
          onDropFiles={(paths) => void pushFiles(paths)}
        />
      </main>
      {toast !== null ? (
        <div className={toast.error ? 'mirror-toast is-error' : 'mirror-toast'} role="status">
          {toast.text}
        </div>
      ) : null}
    </div>
  )
}
