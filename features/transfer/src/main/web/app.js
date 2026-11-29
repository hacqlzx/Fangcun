'use strict'

const CHUNK_FALLBACK = 8 * 1024 * 1024
const MAX_TEXT = 32 * 1024
const app = document.getElementById('app')

const state = {
  screen: 'boot',
  tab: 'send',
  session: null,
  files: [],
  texts: [],
  uploads: [],
  downloaded: new Set(),
  offline: false,
  error: '',
  codeValue: '',
  codeError: '',
  codeLock: 0,
  textDraft: '',
  composerFocus: false,
}

let events = null
let codeTimer = 0
let pumping = false

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild)
}

function parseJson(text) {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

function httpError(status, body) {
  const message =
    body && body.error && typeof body.error.message === 'string'
      ? body.error.message
      : `请求失败（${status}）`
  const error = new Error(message)
  error.status = status
  error.body = body
  return error
}

async function api(path, options = {}) {
  const headers = { 'X-FC-Request': '1', ...(options.headers || {}) }
  if (options.body !== undefined && headers['Content-Type'] === undefined) {
    headers['Content-Type'] = 'application/json'
  }
  const response = await fetch(path, {
    credentials: 'same-origin',
    ...options,
    headers,
  })
  const text = await response.text()
  const body = text ? parseJson(text) : null
  if (!response.ok) throw httpError(response.status, body)
  return body
}

function formatBytes(value) {
  if (!Number.isFinite(value) || value < 0) return '—'
  if (value < 1024) return `${value} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let size = value / 1024
  let index = 0
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024
    index += 1
  }
  return `${size >= 100 ? size.toFixed(0) : size.toFixed(1)} ${units[index]}`
}

function formatTime(value) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

function textBytes(value) {
  return new TextEncoder().encode(value).length
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function toast(message) {
  const existing = document.querySelector('.toast')
  if (existing) existing.remove()
  const node = el('div', 'toast', message)
  document.body.appendChild(node)
  setTimeout(() => node.remove(), 2400)
}

function render() {
  clear(app)
  if (state.screen === 'boot') {
    renderBoot()
    return
  }
  if (state.screen === 'code') {
    renderCode()
    return
  }
  if (state.screen === 'closed') {
    renderClosed()
    return
  }
  renderReady()
}

function renderBoot() {
  const wrap = el('div', 'boot')
  if (state.error) {
    wrap.append(
      el('strong', '', '连接电脑失败'),
      el('p', '', state.error),
      button('重试', 'primary', () => {
        state.error = ''
        void boot()
      }),
    )
  } else {
    wrap.append(el('div', 'spinner'), el('p', '', '正在连接电脑…'))
  }
  app.appendChild(wrap)
}

function renderCode() {
  const wrap = el('div', 'code-screen')
  wrap.append(
    el('h1', '', '方寸快传'),
    el('p', '', '输入电脑快传页面上显示的 6 位访问码。'),
  )
  const input = el('input', 'code-input')
  input.id = 'code-input'
  input.type = 'text'
  input.inputMode = 'numeric'
  input.autocomplete = 'one-time-code'
  input.maxLength = 6
  input.value = state.codeValue
  input.disabled = state.codeLock > 0
  input.addEventListener('input', () => {
    input.value = input.value.replace(/\D/g, '').slice(0, 6)
    state.codeValue = input.value
  })
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      void submitCode()
    }
  })
  wrap.appendChild(input)

  const error = el('div', 'code-error', state.codeError)
  wrap.appendChild(error)

  if (state.codeLock > 0) {
    wrap.appendChild(el('div', 'code-hint', `尝试次数过多，请 ${state.codeLock} 秒后再试`))
  } else {
    const submit = button('连接电脑', 'primary', () => void submitCode())
    submit.disabled = state.codeValue.length !== 6
    input.addEventListener('input', () => {
      submit.disabled = state.codeValue.length !== 6
    })
    wrap.appendChild(submit)
  }

  wrap.appendChild(el('div', 'code-hint', '访问码显示在电脑的局域网快传页面上'))
  app.appendChild(wrap)
  requestAnimationFrame(() => {
    if (state.codeLock === 0) input.focus()
  })
}

function renderClosed() {
  const wrap = el('div', 'closed')
  wrap.append(
    el('strong', '', '快传已结束'),
    el('p', '', '请在电脑上重新开启快传，然后重新扫码。'),
    button('重新连接', 'primary', () => location.reload()),
  )
  app.appendChild(wrap)
}

function renderReady() {
  const top = el('header', 'top')
  const brand = el('div', 'brand')
  brand.append(
    el('h1', '', '方寸快传'),
    el('div', 'device', state.session ? `电脑 · ${state.session.deviceName}` : '电脑'),
  )
  const conn = el('div', 'conn')
  conn.id = 'conn'
  conn.append(el('span', 'dot'), el('span', '', '已连接'))
  conn.lastChild.id = 'conn-label'
  top.append(brand, conn)

  const banner = el('div', 'banner', '连接中断，正在重试…')
  banner.id = 'banner'
  banner.hidden = !state.offline

  const tabs = el('div', 'tabs')
  tabs.setAttribute('role', 'tablist')
  tabs.append(
    tabButton('send', '发送'),
    tabButton('receive', '接收'),
    tabButton('text', '文字'),
  )

  const panel = el('div', 'panel')
  panel.id = 'panel'
  app.append(top, banner, tabs, panel)
  renderPanel()
  app.appendChild(el('div', 'note', '仅限同一局域网 · 关闭网页即断开'))
  renderStatus()
}

function tabButton(tab, label) {
  const buttonNode = el('button', 'tab')
  buttonNode.type = 'button'
  buttonNode.dataset.tab = tab
  buttonNode.setAttribute('role', 'tab')
  buttonNode.setAttribute('aria-selected', state.tab === tab ? 'true' : 'false')
  buttonNode.textContent = label
  if (tab === 'receive' && state.files.length > 0) {
    const count = el('span', 'count', String(state.files.length))
    buttonNode.appendChild(count)
  }
  buttonNode.addEventListener('click', () => {
    state.tab = tab
    state.composerFocus = tab === 'text'
    renderTabs()
    renderPanel()
  })
  return buttonNode
}

function renderTabs() {
  for (const node of app.querySelectorAll('.tab')) {
    node.setAttribute('aria-selected', node.dataset.tab === state.tab ? 'true' : 'false')
    const existing = node.querySelector('.count')
    if (existing) existing.remove()
    if (node.dataset.tab === 'receive' && state.files.length > 0) {
      node.appendChild(el('span', 'count', String(state.files.length)))
    }
  }
}

function renderStatus() {
  const conn = document.getElementById('conn')
  const label = document.getElementById('conn-label')
  const banner = document.getElementById('banner')
  if (conn) conn.classList.toggle('offline', state.offline)
  if (label) label.textContent = state.offline ? '重连中' : '已连接'
  if (banner) banner.hidden = !state.offline
}

function renderPanel() {
  const panel = document.getElementById('panel')
  if (!panel) return
  clear(panel)
  if (state.tab === 'send') renderSend(panel)
  else if (state.tab === 'receive') renderReceive(panel)
  else renderText(panel)
}

function button(label, className, onClick) {
  const node = el('button', `btn ${className}`.trim(), label)
  node.type = 'button'
  node.addEventListener('click', onClick)
  return node
}

function renderSend(panel) {
  const card = el('section', 'card')
  const head = el('div', 'card-head')
  head.append(el('h2', '', '发送到电脑'))
  card.appendChild(head)

  const pick = el('div', 'pick')
  const input = el('input')
  input.type = 'file'
  input.multiple = true
  input.hidden = true
  input.id = 'file-input'
  input.addEventListener('change', () => {
    handleFiles(input.files)
    input.value = ''
  })
  pick.append(
    el('strong', '', '把文件传到电脑'),
    el('span', '', '可多选 · 单个最大 4 GB'),
    el('span', 'hint', '大文件请保持页面前台'),
    button('选择文件', 'primary', () => input.click()),
    input,
  )
  card.appendChild(pick)

  if (state.uploads.length > 0) {
    const head2 = el('div', 'card-head')
    const active = state.uploads.filter(
      (item) => item.status === 'uploading' || item.status === 'creating' || item.status === 'queued',
    ).length
    head2.append(el('h2', '', active > 0 ? `上传中 · ${active}` : '上传记录'))
    card.appendChild(head2)
    for (const item of state.uploads) {
      card.appendChild(uploadRow(item))
    }
  }
  panel.appendChild(card)
}

function uploadRow(item) {
  const row = el('div', 'file-row')
  row.dataset.upload = item.clientId
  const main = el('div', 'file-main')
  const name = el('div', 'file-name', item.name)
  name.title = item.name
  main.append(name, el('div', 'file-meta', `手机 → 电脑 · ${formatBytes(item.size)}`))
  const actions = el('div', 'file-actions')
  const track = el('div', 'progress-track')
  const fill = el('div', 'progress-fill')
  if (item.status === 'failed') fill.classList.add('failed')
  if (item.status === 'done') fill.classList.add('done')
  fill.style.width = `${item.size > 0 ? Math.min(100, Math.round((item.uploaded / item.size) * 100)) : 0}%`
  track.appendChild(fill)
  const status = el('div', 'file-status', statusText(item))
  if (item.status === 'done') status.classList.add('done')
  if (item.status === 'failed') status.classList.add('failed')
  actions.append(track, status)
  if (item.status === 'queued' || item.status === 'creating' || item.status === 'uploading') {
    const cancel = button('取消', 'ghost small', () => void cancelUpload(item))
    actions.appendChild(cancel)
  }
  row.append(main, actions)
  if (item.error) row.appendChild(el('div', 'file-err', item.error))
  return row
}

function statusText(item) {
  if (item.status === 'queued') return '等待'
  if (item.status === 'creating') return '准备中'
  if (item.status === 'uploading') {
    const pct = item.size > 0 ? Math.min(99, Math.round((item.uploaded / item.size) * 100)) : 0
    return `${pct}%`
  }
  if (item.status === 'done') return '已保存'
  if (item.status === 'failed') return '失败'
  if (item.status === 'cancelled') return '已取消'
  return ''
}

function updateUploadRow(item) {
  const row = app.querySelector(`[data-upload="${item.clientId}"]`)
  if (!row) return
  const fill = row.querySelector('.progress-fill')
  const status = row.querySelector('.file-status')
  const pct = item.size > 0 ? Math.min(100, Math.round((item.uploaded / item.size) * 100)) : 0
  if (fill) fill.style.width = `${pct}%`
  if (status) status.textContent = statusText(item)
}

function renderReceive(panel) {
  const card = el('section', 'card')
  const head = el('div', 'card-head')
  head.append(el('h2', '', '电脑发来的文件'))
  card.appendChild(head)

  if (state.files.length === 0) {
    const empty = el('div', 'empty')
    empty.append(el('strong', '', '还没有文件'), el('span', '', '在电脑快传页面选择文件后会出现在这里'))
    card.appendChild(empty)
  } else {
    for (const file of state.files) {
      const row = el('div', 'file-row')
      const main = el('div', 'file-main')
      const name = el('div', 'file-name', file.name)
      name.title = file.name
      main.append(name, el('div', 'file-meta', `电脑 → 手机 · ${formatBytes(file.size)}`))
      const actions = el('div', 'file-actions')
      const download = button(
        state.downloaded.has(file.id) ? '再次下载' : '下载',
        'primary small',
        (event) => void downloadFile(file, event.currentTarget),
      )
      actions.append(el('div', 'file-status', ''), download)
      row.append(main, actions)
      card.appendChild(row)
    }
  }
  panel.appendChild(card)
  panel.appendChild(el('div', 'note', '下载进度见浏览器的下载通知'))
}

function renderText(panel) {
  const card = el('section', 'card')
  const head = el('div', 'card-head')
  head.append(el('h2', '', '文字互传'))
  card.appendChild(head)

  const messages = el('div', 'messages')
  messages.id = 'messages'
  if (state.texts.length === 0) {
    const empty = el('div', 'empty')
    empty.append(el('strong', '', '还没有文字'), el('span', '', '发一段文字到电脑，或等待电脑发来'))
    messages.appendChild(empty)
  } else {
    for (const item of state.texts) messages.appendChild(messageNode(item))
    requestAnimationFrame(() => {
      messages.scrollTop = messages.scrollHeight
    })
  }
  card.appendChild(messages)

  const composer = el('div', 'composer')
  const textarea = el('textarea')
  textarea.placeholder = '输入要发到电脑的文字…'
  textarea.value = state.textDraft
  textarea.maxLength = 32768
  const count = el('span', 'composer-count', `${textBytes(state.textDraft)} / ${MAX_TEXT}`)
  textarea.addEventListener('input', () => {
    state.textDraft = textarea.value
    count.textContent = `${textBytes(state.textDraft)} / ${MAX_TEXT}`
  })
  textarea.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      void sendText()
    }
  })
  const send = button('发送', 'primary', () => void sendText())
  send.disabled = state.textDraft.trim() === ''
  textarea.addEventListener('input', () => {
    send.disabled = state.textDraft.trim() === ''
  })
  const row = el('div', 'composer-row')
  row.append(count, send)
  composer.append(textarea, row)
  card.appendChild(composer)
  panel.appendChild(card)

  if (state.composerFocus) {
    state.composerFocus = false
    requestAnimationFrame(() => textarea.focus())
  }
}

function messageNode(item) {
  const mine = item.direction === 'to-pc'
  const wrap = el('div', `message${mine ? ' mine' : ''}`)
  wrap.appendChild(el('div', 'bubble', item.text))
  const meta = el('div', 'message-meta')
  meta.append(el('span', '', mine ? '我' : '电脑'), el('span', '', formatTime(item.at)))
  if (!mine) {
    const copy = el('button', 'link', '复制')
    copy.type = 'button'
    copy.addEventListener('click', () => void copyText(item.text))
    meta.appendChild(copy)
  }
  wrap.appendChild(meta)
  return wrap
}

function handleFiles(fileList) {
  const files = Array.from(fileList || [])
  for (const file of files) {
    state.uploads.push({
      clientId: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      file,
      name: file.name,
      size: file.size,
      uploaded: 0,
      status: 'queued',
      uploadId: null,
      error: '',
      xhr: null,
      cancelRequested: false,
    })
  }
  if (files.length > 0) {
    state.tab = 'send'
    renderTabs()
    renderPanel()
    void pumpUploads()
  }
}

async function pumpUploads() {
  if (pumping || state.screen !== 'ready') return
  const next = state.uploads.find((item) => item.status === 'queued')
  if (!next) return
  pumping = true
  await uploadItem(next)
  pumping = false
  if (state.screen === 'ready') void pumpUploads()
}

async function uploadItem(item) {
  item.status = 'creating'
  renderPanel()
  let offset = 0
  try {
    const created = await api('/api/uploads', {
      method: 'POST',
      body: JSON.stringify({
        name: item.name,
        size: item.size,
        mtime: item.file.lastModified || Date.now(),
      }),
    })
    item.uploadId = created.uploadId
    item.name = created.name || item.name
    item.status = 'uploading'
    renderPanel()

    const chunkSize = Number(created.maxChunkBytes) || CHUNK_FALLBACK
    let retries = 0
    while (offset < item.size) {
      if (item.cancelRequested) return
      const blob = item.file.slice(offset, offset + chunkSize)
      try {
        const result = await putChunk(item, offset, blob, (loaded) => {
          item.uploaded = offset + loaded
          updateUploadRow(item)
        })
        offset =
          result && typeof result.received === 'number' ? result.received : offset + blob.size
        item.uploaded = offset
        retries = 0
        updateUploadRow(item)
      } catch (error) {
        if (item.cancelRequested) return
        if (error.status === 401) {
          showCode()
          return
        }
        if (error.status === 409 && error.body && typeof error.body.received === 'number') {
          offset = error.body.received
          item.uploaded = offset
          continue
        }
        if (error.status === 429) {
          await delay(2000)
          continue
        }
        if (error.status === 410 || error.status === 413) throw error
        if (retries >= 3) throw error
        retries += 1
        await delay(500 * retries)
      }
    }

    const completed = await api(`/api/uploads/${encodeURIComponent(item.uploadId)}/complete`, {
      method: 'POST',
      body: '{}',
    })
    item.status = 'done'
    item.uploaded = item.size
    item.name = (completed && completed.name) || item.name
    item.uploadId = null
    renderPanel()
  } catch (error) {
    if (item.cancelRequested) return
    if (error.status === 401) {
      showCode()
      return
    }
    item.status = 'failed'
    item.error = error instanceof Error ? error.message : '上传失败'
    renderPanel()
  }
}

function putChunk(item, offset, blob, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    item.xhr = xhr
    xhr.open('PUT', `/api/uploads/${encodeURIComponent(item.uploadId)}?offset=${offset}`)
    xhr.setRequestHeader('X-FC-Request', '1')
    xhr.setRequestHeader('Content-Type', 'application/octet-stream')
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.min(event.loaded, blob.size))
    }
    xhr.onload = () => {
      item.xhr = null
      const body = parseJson(xhr.responseText)
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(body || {})
      } else {
        reject(httpError(xhr.status, body))
      }
    }
    xhr.onerror = () => {
      item.xhr = null
      reject(Object.assign(new Error('网络中断'), { status: 0 }))
    }
    xhr.onabort = () => {
      item.xhr = null
      reject(Object.assign(new Error('已取消'), { status: -1 }))
    }
    xhr.send(blob)
  })
}

async function cancelUpload(item) {
  item.cancelRequested = true
  if (item.xhr) {
    try {
      item.xhr.abort()
    } catch {
      // 已结束。
    }
  }
  if (item.uploadId) {
    try {
      await api(`/api/uploads/${encodeURIComponent(item.uploadId)}`, { method: 'DELETE' })
    } catch {
      // 后端可能已经清理。
    }
  }
  item.uploadId = null
  item.status = 'cancelled'
  renderPanel()
}

async function downloadFile(file, buttonNode) {
  try {
    const ticket = await api(`/api/files/${encodeURIComponent(file.id)}/ticket`, {
      method: 'POST',
      body: '{}',
    })
    const anchor = document.createElement('a')
    anchor.href = ticket.url
    anchor.download = file.name
    anchor.rel = 'noopener'
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    state.downloaded.add(file.id)
    if (buttonNode) {
      buttonNode.textContent = '已开始'
      buttonNode.disabled = true
    }
  } catch (error) {
    toast(error instanceof Error ? error.message : '下载失败')
    if (error.status === 401) showCode()
  }
}

async function sendText() {
  const text = state.textDraft.trim()
  if (text === '') return
  try {
    const result = await api('/api/text', {
      method: 'POST',
      body: JSON.stringify({ text }),
    })
    state.texts.push({ id: result.id, direction: 'to-pc', text, at: result.at })
    state.textDraft = ''
    state.composerFocus = true
    renderPanel()
  } catch (error) {
    toast(error instanceof Error ? error.message : '发送失败')
    if (error.status === 401) showCode()
  }
}

async function copyText(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text)
      toast('已复制')
      return
    }
  } catch {
    // 非安全上下文或权限被拒，走兜底。
  }
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', 'readonly')
  textarea.style.position = 'fixed'
  textarea.style.top = '-1000px'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  textarea.select()
  textarea.setSelectionRange(0, text.length)
  try {
    const ok = document.execCommand('copy')
    toast(ok ? '已复制' : '请长按文字复制')
  } catch {
    toast('请长按文字复制')
  } finally {
    textarea.remove()
  }
}

async function submitCode() {
  const code = state.codeValue.replace(/\D/g, '').slice(0, 6)
  if (code.length !== 6) {
    state.codeError = '请输入 6 位访问码'
    render()
    return
  }
  try {
    await api('/api/auth/code', { method: 'POST', body: JSON.stringify({ code }) })
    state.codeValue = ''
    state.codeError = ''
    await boot()
  } catch (error) {
    state.codeError = error instanceof Error ? error.message : '连接失败'
    if (error.status === 429) {
      const seconds = Number((state.codeError.match(/\d+/) || [30])[0])
      startCodeLock(seconds)
    } else {
      render()
    }
  }
}

function startCodeLock(seconds) {
  state.codeLock = Math.max(1, seconds)
  if (codeTimer) clearInterval(codeTimer)
  render()
  codeTimer = setInterval(() => {
    state.codeLock -= 1
    if (state.codeLock <= 0) {
      clearInterval(codeTimer)
      codeTimer = 0
      state.codeLock = 0
    }
    render()
  }, 1000)
}

function showCode() {
  state.screen = 'code'
  state.session = null
  state.uploads = []
  state.files = []
  state.texts = []
  state.offline = false
  if (events) {
    events.close()
    events = null
  }
  render()
}

async function loadFiles() {
  try {
    const data = await api('/api/files')
    state.files = Array.isArray(data.files) ? data.files : []
    if (state.tab === 'receive') renderPanel()
    renderTabs()
  } catch (error) {
    if (error.status === 401) showCode()
  }
}

function connectEvents() {
  if (events) events.close()
  const source = new EventSource('/api/events')
  events = source

  source.addEventListener('open', () => {
    if (!state.offline) return
    state.offline = false
    renderStatus()
  })

  source.addEventListener('ready', () => {
    state.offline = false
    renderStatus()
  })

  source.addEventListener('text', (event) => {
    const data = parseJson(event.data)
    if (!data) return
    state.texts.push({
      id: data.id,
      direction: 'to-phone',
      text: data.text,
      at: data.at,
    })
    if (state.texts.length > 50) state.texts = state.texts.slice(-50)
    if (state.tab === 'text') {
      const list = document.getElementById('messages')
      if (list) {
        const empty = list.querySelector('.empty')
        if (empty) empty.remove()
        list.appendChild(messageNode(state.texts[state.texts.length - 1]))
        requestAnimationFrame(() => {
          list.scrollTop = list.scrollHeight
        })
      }
    }
  })

  source.addEventListener('queue', (event) => {
    const data = parseJson(event.data)
    if (!data) return
    state.files = Array.isArray(data.files) ? data.files : []
    if (state.tab === 'receive') renderPanel()
    renderTabs()
  })

  source.addEventListener('closed', () => {
    state.screen = 'closed'
    state.offline = true
    source.close()
    render()
  })

  source.onerror = () => {
    if (state.screen === 'closed') return
    if (state.offline) return
    state.offline = true
    renderStatus()
  }
}

async function boot() {
  try {
    const session = await api('/api/session')
    state.session = session
    state.texts = Array.isArray(session.texts) ? session.texts : []
    state.screen = 'ready'
    state.offline = false
    state.error = ''
    render()
    connectEvents()
    await loadFiles()
  } catch (error) {
    if (error.status === 401) {
      showCode()
      return
    }
    state.screen = 'boot'
    state.error = error instanceof Error ? error.message : '连接失败'
    render()
  }
}

void boot()
