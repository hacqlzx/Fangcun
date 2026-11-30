/** 手机画面解码与输入转发：WebCodecs 解码，指针与键盘映射到 scrcpy 控制通道。 */

import {
  type PhoneCodec,
  type PhoneInput,
  type PhoneKey,
  type PhoneSession,
  type PhoneVideoMessage,
  type PhoneVideoSize,
  phoneChannels,
  phoneClockSchema,
  phoneInputMessageSchema,
  phoneViewerAttachSchema,
  phoneViewerStateSchema,
  phoneVoidOutcomeSchema,
} from '@fangcun/contracts'
import { call, listen, notify } from '@fangcun/ipc/renderer'
import { useCallback, useEffect, useRef, useState } from 'react'
import { PhoneIcon } from '../ui/icons'
import { codecString, concatBytes, type QueuedFrame } from './viewer-media'

/** 每个查看窗口一份解码器：只订阅主进程推送的码流，不反向依赖主进程状态。 */
class ViewerEngine {
  private readonly context: CanvasRenderingContext2D | null
  private decoder: VideoDecoder | null = null
  private codec: PhoneCodec | null = null
  private size: PhoneVideoSize | null = null
  private config: Uint8Array | null = null
  private frames: QueuedFrame[] = []
  private clock: { ptsUs: number; atMs: number } | null = null
  private raf = 0
  private destroyed = false
  private error: string | null = null
  private readonly observer: ResizeObserver

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly onError: (message: string) => void,
    private readonly onFrameSize: (size: PhoneVideoSize) => void,
  ) {
    this.context = canvas.getContext('2d', { alpha: false })
    this.observer = new ResizeObserver(() => this.layout())
    const slot = canvas.parentElement
    if (slot !== null) this.observer.observe(slot)
    this.raf = requestAnimationFrame(this.render)
  }

  setInitial(codec: PhoneCodec | null, size: PhoneVideoSize | null): void {
    if (codec !== null && this.codec === null) this.codec = codec
    if (size !== null && this.size === null) this.applySize(size)
  }

  get videoSize(): PhoneVideoSize | null {
    return this.size
  }

  handle(message: PhoneVideoMessage): void {
    if (this.destroyed) return
    if (message.kind === 'codec') {
      if (this.codec !== message.codec) {
        this.codec = message.codec
        this.resetDecoder()
      }
      return
    }
    if (message.kind === 'session') {
      this.applySize({ width: message.width, height: message.height })
      this.resetDecoder()
      return
    }
    if (message.config) {
      this.config = message.data
      return
    }
    if (this.decoder === null) {
      if (!message.key) return
      if (!this.createDecoder()) return
    }
    const decoder = this.decoder
    if (decoder === null) return
    const data =
      message.key && this.config !== null ? concatBytes(this.config, message.data) : message.data
    try {
      decoder.decode(
        new EncodedVideoChunk({
          type: message.key ? 'key' : 'delta',
          timestamp: message.ptsUs,
          data,
        }),
      )
    } catch (error) {
      this.fail(error instanceof Error ? error.message : '画面解码失败')
    }
  }

  setClock(clock: { ptsUs: number; atMs: number }): void {
    this.clock = clock
  }

  destroy(): void {
    this.destroyed = true
    this.observer.disconnect()
    cancelAnimationFrame(this.raf)
    for (const item of this.frames) item.frame.close()
    this.frames = []
    this.closeDecoder()
  }

  /** 解码器可能已被浏览器在 error 回调里关闭，重复 close 会抛 InvalidStateError。 */
  private closeDecoder(): void {
    const decoder = this.decoder
    this.decoder = null
    if (decoder === null) return
    try {
      decoder.close()
    } catch {
      // 已经关闭。
    }
  }

  private applySize(size: PhoneVideoSize): void {
    if (this.size?.width === size.width && this.size?.height === size.height) return
    this.size = size
    this.canvas.width = size.width
    this.canvas.height = size.height
    for (const item of this.frames) item.frame.close()
    this.frames = []
    this.layout()
  }

  /** 画面保持视频宽高比居中，黑边留给舞台背景；输入坐标按画布 rect 换算，不受黑边影响。 */
  private layout(): void {
    if (this.size === null) return
    const slot = this.canvas.parentElement
    if (slot === null) return
    const width = slot.clientWidth
    const height = slot.clientHeight
    if (width <= 0 || height <= 0) return
    const scale = Math.min(width / this.size.width, height / this.size.height)
    this.canvas.style.width = `${Math.max(1, Math.round(this.size.width * scale))}px`
    this.canvas.style.height = `${Math.max(1, Math.round(this.size.height * scale))}px`
  }

  private resetDecoder(): void {
    this.closeDecoder()
    this.config = null
    for (const item of this.frames) item.frame.close()
    this.frames = []
  }

  private createDecoder(): boolean {
    if (this.codec === null) return false
    try {
      const decoder = new VideoDecoder({
        output: (frame) => this.onFrame(frame),
        error: (error) => this.fail(error.message),
      })
      decoder.configure({
        codec: codecString(this.codec, this.config),
        ...(this.size === null
          ? {}
          : { codedWidth: this.size.width, codedHeight: this.size.height }),
        optimizeForLatency: true,
        ...(this.codec === 'h264' ? { avc: { format: 'annexb' as const } } : {}),
      })
      this.decoder = decoder
      return true
    } catch (error) {
      this.fail(error instanceof Error ? error.message : '当前编码不可用，请改用 H.264')
      return false
    }
  }

  private onFrame(frame: VideoFrame): void {
    if (this.destroyed) {
      frame.close()
      return
    }
    if (
      this.size === null ||
      frame.displayWidth !== this.size.width ||
      frame.displayHeight !== this.size.height
    ) {
      const size = { width: frame.displayWidth, height: frame.displayHeight }
      this.applySize(size)
      this.onFrameSize(size)
    }
    if (this.frames.length >= 3) {
      const dropped = this.frames.shift()
      dropped?.frame.close()
    }
    this.frames.push({ frame, ptsUs: frame.timestamp })
  }

  private render = (): void => {
    if (this.destroyed) return
    if (this.error !== null) {
      this.raf = requestAnimationFrame(this.render)
      return
    }
    const now = Date.now()
    while (this.frames.length > 0) {
      const head = this.frames[0]
      if (head === undefined) break
      const due =
        this.clock === null ? now : this.clock.atMs + (head.ptsUs - this.clock.ptsUs) / 1000
      if (this.frames.length > 2 || due <= now + 1) {
        this.frames.shift()
        if (this.context !== null) {
          try {
            this.context.drawImage(head.frame, 0, 0, this.canvas.width, this.canvas.height)
          } catch {
            // 帧已被关闭或解码失败：跳过这一帧，等下一个关键帧自愈。
          }
        }
        head.frame.close()
        continue
      }
      break
    }
    this.raf = requestAnimationFrame(this.render)
  }

  private fail(message: string): void {
    if (this.error !== null) return
    this.error = message
    this.closeDecoder()
    this.onError(message)
  }
}

function keyFromEvent(event: React.KeyboardEvent): string | null {
  switch (event.key) {
    case 'Enter':
      return 'enter'
    case 'Backspace':
      return 'del'
    case 'Delete':
      return 'forward-del'
    case 'Tab':
      return 'tab'
    case 'Escape':
      return 'escape'
    case 'Home':
      return 'move-home'
    case 'End':
      return 'move-end'
    case 'ArrowUp':
      return 'arrow-up'
    case 'ArrowDown':
      return 'arrow-down'
    case 'ArrowLeft':
      return 'arrow-left'
    case 'ArrowRight':
      return 'arrow-right'
    case ' ':
      return 'space'
    default:
      return null
  }
}

/** 内嵌画面属性：serial 定位会话，active 控制是否订阅码流并保持解码器存活。 */
export interface PhoneViewerProps {
  readonly serial: string
  readonly kind: 'page' | 'popout'
  readonly active: boolean
  readonly className?: string
  readonly session: PhoneSession | null
  readonly onSession: (session: PhoneSession) => void
  readonly onDecoderError?: (message: string) => void
  readonly onVideoSize?: (size: PhoneVideoSize) => void
  readonly onDock?: () => void
  /** 拖入本地文件：路径来自 preload 的 webUtils，由调用方决定推送目标。 */
  readonly onDropFiles?: (paths: readonly string[]) => void
}

/**
 * 内嵌画面：订阅码流 → WebCodecs 解码 → canvas。
 * 鼠标/键盘直接走 scrcpy 控制通道；音频时钟用于把画面按播放位置对齐。
 */
export function PhoneViewer({
  serial,
  kind,
  active,
  className,
  session,
  onSession,
  onDecoderError,
  onVideoSize,
  onDock,
  onDropFiles,
}: PhoneViewerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const screenRef = useRef<HTMLDivElement>(null)
  const imeRef = useRef<HTMLTextAreaElement>(null)
  const composingRef = useRef(false)
  const engineRef = useRef<ViewerEngine | null>(null)
  const sizeRef = useRef<PhoneVideoSize | null>(null)
  const draggingRef = useRef(false)
  const dragDepthRef = useRef(0)
  const [decoderError, setDecoderError] = useState<string | null>(null)
  const [dropActive, setDropActive] = useState(false)
  const callbacksRef = useRef({ onSession, onVideoSize, onDecoderError, onDropFiles })
  callbacksRef.current = { onSession, onVideoSize, onDecoderError, onDropFiles }
  const state = session?.state ?? 'idle'
  const dropEnabled = onDropFiles !== undefined && state === 'streaming'

  const reportError = useCallback((message: string) => {
    setDecoderError(message)
    callbacksRef.current.onDecoderError?.(message)
  }, [])

  // 通道订阅 + 解码器生命周期：与挂载/卸载严格配对，切到小窗时页面端彻底停止解码。
  useEffect(() => {
    if (!active) return
    const canvas = canvasRef.current
    if (canvas === null) return
    setDecoderError(null)
    const engine = new ViewerEngine(canvas, reportError, (size) => {
      sizeRef.current = size
      callbacksRef.current.onVideoSize?.(size)
    })
    engineRef.current = engine
    const unsubscribeVideo = window.fangcun.bridge.subscribe(phoneChannels.video, (payload) => {
      const message = payload as PhoneVideoMessage
      if (message.serial !== serial) return
      if (message.kind === 'session') {
        sizeRef.current = { width: message.width, height: message.height }
        callbacksRef.current.onVideoSize?.(sizeRef.current)
      }
      engine.handle(message)
    })
    const unsubscribeClock = listen(phoneChannels.audioClock, phoneClockSchema, (clock) => {
      if (clock.serial === serial) engine.setClock({ ptsUs: clock.ptsUs, atMs: clock.atMs })
    })
    let disposed = false
    void call(
      phoneChannels.viewerAttach,
      { request: phoneViewerAttachSchema, response: phoneViewerStateSchema },
      { serial, kind },
    )
      .then((state) => {
        if (disposed) return
        callbacksRef.current.onSession(state.session)
        engine.setInitial(state.codec, state.session.videoSize)
        if (state.session.videoSize !== null) {
          sizeRef.current = state.session.videoSize
          callbacksRef.current.onVideoSize?.(state.session.videoSize)
        }
      })
      .catch(() => undefined)

    return () => {
      disposed = true
      unsubscribeVideo()
      unsubscribeClock()
      engine.destroy()
      if (engineRef.current === engine) engineRef.current = null
      void call(
        phoneChannels.viewerDetach,
        { request: phoneViewerAttachSchema, response: phoneVoidOutcomeSchema },
        { serial, kind },
      ).catch(() => undefined)
    }
  }, [active, serial, kind, reportError])

  // 外部会话状态变化（开始/停止/画质）同步给解码器尺寸与页面覆盖层。
  useEffect(() => {
    if (session?.videoSize) {
      sizeRef.current = session.videoSize
    }
  }, [session?.videoSize])

  const pointOf = (event: React.PointerEvent<HTMLCanvasElement>): PhoneInput | null => {
    const size = sizeRef.current
    if (size === null) return null
    const rect = event.currentTarget.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return null
    return {
      type: 'touch',
      action: 'down',
      x: ((event.clientX - rect.left) / rect.width) * size.width,
      y: ((event.clientY - rect.top) / rect.height) * size.height,
      width: size.width,
      height: size.height,
    }
  }

  const send = (input: PhoneInput) => {
    notify(phoneChannels.input, phoneInputMessageSchema.parse({ serial, input }))
  }

  const onPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    // 焦点交给隐藏输入框：中文输入法需要在可编辑元素上才能收到组合事件。
    event.preventDefault()
    imeRef.current?.focus({ preventScroll: true })
    if (event.button === 2) {
      event.preventDefault()
      send({ type: 'key', key: 'back' })
      return
    }
    if (event.button === 1) {
      event.preventDefault()
      send({ type: 'key', key: 'home' })
      return
    }
    if (event.button !== 0) return
    const point = pointOf(event)
    if (point === null || point.type !== 'touch') return
    event.currentTarget.setPointerCapture(event.pointerId)
    draggingRef.current = true
    send({ ...point, action: 'down' })
  }

  const onPointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!draggingRef.current) return
    const point = pointOf(event)
    if (point === null || point.type !== 'touch') return
    send({ ...point, action: 'move' })
  }

  const onPointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!draggingRef.current) return
    draggingRef.current = false
    const point = pointOf(event)
    if (point === null || point.type !== 'touch') return
    send({ ...point, action: 'up' })
  }

  const onWheel = (event: React.WheelEvent<HTMLCanvasElement>) => {
    event.preventDefault()
    const size = sizeRef.current
    if (size === null) return
    const rect = event.currentTarget.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return
    send({
      type: 'scroll',
      x: ((event.clientX - rect.left) / rect.width) * size.width,
      y: ((event.clientY - rect.top) / rect.height) * size.height,
      width: size.width,
      height: size.height,
      dx: event.deltaX === 0 ? 0 : event.deltaX > 0 ? -1 : 1,
      dy: event.deltaY === 0 ? 0 : event.deltaY > 0 ? -1 : 1,
    })
  }

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.ctrlKey && event.key.toLowerCase() === 'v') {
      event.preventDefault()
      send({ type: 'paste' })
      return
    }
    if (event.altKey && event.key.toLowerCase() === 'o') {
      event.preventDefault()
      send({ type: 'power' })
      return
    }
    // 输入法组合中（选词、联想）不转发按键，等 compositionend 后的 input 一次性发送。
    if (composingRef.current || event.nativeEvent.isComposing) return
    const key = keyFromEvent(event)
    if (key !== null) {
      event.preventDefault()
      send({ type: 'key', key: key as PhoneKey })
    }
  }

  /**
   * 文本统一走 input 事件：英文逐字、中文输入法在 compositionend 之后都会触发一次
   * input，取输入框内容整段发送，然后清空，避免光标与内容累积。
   */
  const onImeInput = (event: React.InputEvent<HTMLTextAreaElement>) => {
    if (composingRef.current || event.nativeEvent.isComposing) return
    const field = event.currentTarget
    const text = field.value
    if (text === '') return
    field.value = ''
    send({ type: 'text', text })
  }

  /**
   * 拖入文件：原生拖拽事件挂在画面容器上，dragover 只接受带 Files 的拖动。
   * 用进入计数抵消子元素间移动触发的 leave，避免遮罩闪烁。
   */
  useEffect(() => {
    const element = screenRef.current
    if (!dropEnabled || element === null) return
    const onEnter = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes('Files') !== true) return
      event.preventDefault()
      dragDepthRef.current += 1
      setDropActive(true)
    }
    const onOver = (event: DragEvent) => {
      event.preventDefault()
      if (event.dataTransfer !== null) event.dataTransfer.dropEffect = 'copy'
    }
    const onLeave = () => {
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
      if (dragDepthRef.current === 0) setDropActive(false)
    }
    const onDropEvent = (event: DragEvent) => {
      dragDepthRef.current = 0
      setDropActive(false)
      event.preventDefault()
      const transfer = event.dataTransfer
      if (transfer === null) return
      const paths: string[] = []
      for (const file of transfer.files) {
        const path = window.fangcun.bridge.filePath?.(file)
        if (path !== undefined && path !== '') paths.push(path)
      }
      if (paths.length > 0) callbacksRef.current.onDropFiles?.(paths)
    }
    element.addEventListener('dragenter', onEnter)
    element.addEventListener('dragover', onOver)
    element.addEventListener('dragleave', onLeave)
    element.addEventListener('drop', onDropEvent)
    return () => {
      element.removeEventListener('dragenter', onEnter)
      element.removeEventListener('dragover', onOver)
      element.removeEventListener('dragleave', onLeave)
      element.removeEventListener('drop', onDropEvent)
      setDropActive(false)
    }
  }, [dropEnabled])

  const popoutOpen = session?.popoutOpen === true
  const overlay =
    kind === 'page' && popoutOpen
      ? { title: '画面在小窗中', hint: '关闭小窗会收回工具页，投屏与声音继续。' }
      : state === 'connecting'
        ? { title: '连接中…', hint: '正在等待手机画面。' }
        : state === 'updating-quality'
          ? { title: '正在更新画质…', hint: '只重建该设备的画面，声音不受影响。' }
          : state === 'error'
            ? {
                title: session?.message ?? '投屏失败',
                hint: '检查连接后重试，或在画质里改用 H.264。',
              }
            : state !== 'streaming'
              ? { title: '未投屏', hint: '点击「开始投屏」查看手机画面。' }
              : decoderError !== null
                ? { title: '当前编码不可用', hint: `${decoderError}；请改用 H.264。` }
                : null

  return (
    <div
      ref={screenRef}
      className={`phone-screen${className === undefined ? '' : ` ${className}`}${
        dropActive ? ' is-drop' : ''
      }`}
    >
      <div className="phone-canvas-slot">
        <canvas
          ref={canvasRef}
          className={overlay === null ? 'phone-canvas' : 'phone-canvas phone-canvas-hidden'}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onWheel={onWheel}
          onContextMenu={(event) => event.preventDefault()}
        />
        <textarea
          ref={imeRef}
          className="phone-ime"
          aria-label="手机画面输入"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          onKeyDown={onKeyDown}
          onInput={onImeInput}
          onCompositionStart={() => {
            composingRef.current = true
          }}
          onCompositionEnd={() => {
            composingRef.current = false
            // 组合结束后 Chromium 会再发一次 input，由 onImeInput 统一发送。
          }}
        />
      </div>
      {overlay === null ? null : (
        <div className="phone-screen-overlay">
          <strong>{overlay.title}</strong>
          <span>{overlay.hint}</span>
          {kind === 'page' && popoutOpen && onDock !== undefined ? (
            <button type="button" className="phone-link" onClick={onDock}>
              收回小窗
            </button>
          ) : null}
        </div>
      )}
      {dropActive ? (
        <div className="phone-drop-zone" role="status">
          <PhoneIcon name="upload" size={22} />
          <strong>松手即传到手机</strong>
          <span>APK 直接安装，其他文件存到 Download</span>
        </div>
      ) : null}
      {state === 'streaming' && overlay === null ? (
        <span className="phone-screen-hint">
          点一下画面开始打字 · Ctrl+V 粘贴 · 文件可拖入 · Alt+O 关屏
        </span>
      ) : null}
    </div>
  )
}
