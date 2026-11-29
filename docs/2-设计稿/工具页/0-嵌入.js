/* 工具页嵌入脚本：仅在 ?embed=1 时生效，把工具页自己的窗口 chrome 隐藏，
   并通过 postMessage 与终稿交换主题、演示状态与收藏状态。 */
;(() => {
  const params = new URLSearchParams(location.search)
  if (params.get('embed') !== '1') return
  const docId = params.get('doc') || ''

  const style = document.createElement('style')
  style.id = 'fangcun-embed-style'
  style.textContent = `
    .review, .titlebar, .sidebar, .toolbar, .statusbar { display: none !important; }
    .shell { grid-template-columns: minmax(0, 1fr) !important; }
    .content { max-width: none !important; padding: 0 0 4px !important; }
    .idle-wrap { align-items: safe center !important; }
    .main { overflow: auto; }
    body { background: var(--bg); }
  `
  document.head.appendChild(style)

  const initialTheme = params.get('theme')
  if (initialTheme === 'dark' || initialTheme === 'light') {
    document.documentElement.dataset.theme = initialTheme
  }

  const tabs = () => Array.from(document.querySelectorAll('.review-tab'))
  const activeIndex = () =>
    tabs().findIndex((tab) => tab.getAttribute('aria-selected') === 'true')
  const labelOf = (tab, index) =>
    (tab.textContent || '').trim().replace(/^\d+\s*/, '') || `状态 ${index + 1}`
  const favoriteButton = () => document.getElementById('favorite')
  const favoritePressed = () =>
    favoriteButton()?.getAttribute('aria-pressed') === 'true'

  const post = (message) =>
    parent.postMessage({ source: 'fangcun-tool', doc: docId, ...message }, '*')

  // 工具页自己的脚本执行完后再上报，确保演示 tab 与收藏按钮已就绪。
  function announce() {
    post({ type: 'ready', tabs: tabs().map(labelOf), active: activeIndex() })
    post({ type: 'favorite', pressed: favoritePressed() })
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', announce, { once: true })
  } else {
    announce()
  }
  window.addEventListener('load', announce)

  document.addEventListener(
    'click',
    (event) => {
      const target = event.target
      if (target.closest?.('.review-tab')) {
        window.setTimeout(() => post({ type: 'active', active: activeIndex() }), 0)
        return
      }
      if (target.closest?.('#favorite')) {
        window.setTimeout(
          () => post({ type: 'favorite', pressed: favoritePressed() }),
          0,
        )
      }
    },
    true,
  )

  window.addEventListener('message', (event) => {
    const data = event.data
    if (!data || data.source !== 'fangcun-shell') return
    if (data.type === 'theme') {
      const theme = data.theme === 'dark' ? 'dark' : 'light'
      if (document.documentElement.dataset.theme !== theme) {
        document.documentElement.dataset.theme = theme
      }
      return
    }
    if (data.type === 'tab') {
      tabs()[data.index]?.click()
      return
    }
    if (data.type === 'favorite') {
      const button = favoriteButton()
      if (!button) return
      const pressed = Boolean(data.pressed)
      button.setAttribute('aria-pressed', String(pressed))
      const text = button.querySelector('.txt')
      if (text) text.textContent = pressed ? '已收藏' : '收藏'
    }
  })

  // 工具页内部切主题 / 切状态时同步回终稿。
  new MutationObserver(() => {
    post({ type: 'theme', theme: document.documentElement.dataset.theme })
  }).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  })

  document.addEventListener('DOMContentLoaded', () => {
    const observer = new MutationObserver(() => {
      post({ type: 'active', active: activeIndex() })
    })
    tabs().forEach((tab) =>
      observer.observe(tab, { attributes: true, attributeFilter: ['aria-selected'] }),
    )
  })
})()
