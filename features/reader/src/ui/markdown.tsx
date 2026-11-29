/** Markdown 渲染：GFM 解析、HTML 清洗与代码高亮；图片和待办勾选经由主进程。 */

import {
  type ReaderFile,
  readerChannels,
  readerFileSchema,
  readerOutcomeSchema,
  readerResourceInputSchema,
  readerResourceSchema,
  readerToggleTaskInputSchema,
} from '@fangcun/contracts'
import { call } from '@fangcun/ipc/renderer'
import {
  Children,
  cloneElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import rehypeHighlight from 'rehype-highlight'
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize'
import rehypeSlug from 'rehype-slug'
import remarkGfm from 'remark-gfm'

/** 允许 GFM 的语言类名与表格对齐；原始 HTML 仍由 react-markdown 跳过。 */
const sanitizeSchema = {
  ...defaultSchema,
  attributes: {
    ...defaultSchema.attributes,
    code: [...(defaultSchema.attributes?.code ?? []), ['className', /^language-./]],
    th: [...(defaultSchema.attributes?.th ?? []), 'align'],
    td: [...(defaultSchema.attributes?.td ?? []), 'align'],
  },
}

interface ReaderImageProps {
  readonly src?: string | undefined
  readonly alt?: string | undefined
  readonly title?: string | undefined
  readonly documentPath: string
}

function ReaderImage({ src, alt, title, documentPath }: ReaderImageProps) {
  const [dataUrl, setDataUrl] = useState<string | null>(null)
  const [state, setState] = useState<'idle' | 'loading' | 'remote' | 'failed'>('idle')

  useEffect(() => {
    setDataUrl(null)
    if (src === undefined || src === '') {
      setState('failed')
      return
    }
    if (/^data:image\//i.test(src)) {
      setDataUrl(src)
      setState('idle')
      return
    }
    if (/^(https?:)?\/\//i.test(src)) {
      setState('remote')
      return
    }

    let alive = true
    setState('loading')
    void call(
      readerChannels.resource,
      {
        request: readerResourceInputSchema,
        response: readerOutcomeSchema(readerResourceSchema),
      },
      { documentPath, resourcePath: src },
    )
      .then((result) => {
        if (!alive) return
        if (result.ok) {
          setDataUrl(result.value.dataUrl)
          setState('idle')
        } else {
          setState('failed')
        }
      })
      .catch(() => {
        if (alive) setState('failed')
      })

    return () => {
      alive = false
    }
  }, [src, documentPath])

  if (dataUrl !== null) {
    return <img src={dataUrl} alt={alt ?? ''} title={title} loading="lazy" />
  }

  const label =
    state === 'remote'
      ? '远程图片未加载'
      : state === 'loading'
        ? '图片加载中…'
        : alt === undefined || alt === ''
          ? '图片未加载'
          : `图片未加载：${alt}`
  return (
    <span className="reader-image-placeholder" role="img" aria-label={alt ?? label}>
      {label}
    </span>
  )
}

type TaskCheckboxElement = ReactElement<{ readonly checked?: boolean; readonly type?: string }>

function isTaskCheckbox(node: ReactNode): node is TaskCheckboxElement {
  return (
    isValidElement(node) &&
    node.type === 'input' &&
    (node.props as { readonly type?: string }).type === 'checkbox'
  )
}

interface ReplacedTaskCheckbox {
  readonly children: ReactNode
  readonly checked: boolean | null
}

/**
 * 把 react-markdown 生成的禁用复选框换成可交互版本，同时取出原文勾选状态。
 * 复选框位于任务项第一个段落里，所以需要递归到子节点中替换。
 */
function replaceTaskCheckbox(
  children: ReactNode,
  render: (checked: boolean) => ReactNode,
): ReplacedTaskCheckbox {
  let original: boolean | null = null

  function walk(node: ReactNode): ReactNode {
    if (original !== null) return node
    if (isTaskCheckbox(node)) {
      original = node.props.checked === true
      return render(original)
    }
    if (!isValidElement(node)) return node
    const nested = (node.props as { readonly children?: ReactNode }).children
    if (nested === undefined) return node
    return cloneElement(
      node as ReactElement<{ readonly children?: ReactNode }>,
      undefined,
      walkChildren(nested),
    )
  }

  function walkChildren(nodes: ReactNode): ReactNode {
    return Children.map(nodes, walk)
  }

  return { children: walkChildren(children), checked: original }
}

interface TaskCheckboxProps {
  readonly checked: boolean
  readonly line: number
  readonly onToggle: (line: number, current: boolean) => Promise<boolean>
}

/**
 * 可勾选的任务复选框：只切换 `[ ]` / `[x]`，没有文本光标也不触发编辑。
 * 保存期间禁用，失败时回退到点击前的状态。
 */
function TaskCheckbox({ checked, line, onToggle }: TaskCheckboxProps) {
  const [pending, setPending] = useState<boolean | null>(null)
  const [saving, setSaving] = useState(false)
  const shown = pending ?? checked

  useEffect(() => {
    if (!saving && pending !== null && pending === checked) setPending(null)
  }, [checked, pending, saving])

  return (
    <input
      type="checkbox"
      className="reader-task-checkbox"
      checked={shown}
      disabled={saving}
      aria-label={shown ? '标记为未完成' : '标记为已完成'}
      onChange={(event) => {
        const next = event.target.checked
        const previous = shown
        setPending(next)
        setSaving(true)
        void onToggle(line, shown)
          .then((ok) => {
            if (!ok) setPending(previous)
          })
          .catch(() => setPending(previous))
          .finally(() => setSaving(false))
      }}
    />
  )
}

interface MarkdownViewProps {
  readonly file: ReaderFile
  readonly onOpenRelative: (href: string) => void
  readonly onOpenExternal: (url: string) => void
  /** 勾选写回失败时交给外层提示，不打断阅读。 */
  readonly onError?: ((message: string) => void) | undefined
}

/** Markdown 渲染：GFM + 清洗 + 代码高亮；相对图片通过主进程读取。 */
export function MarkdownView({ file, onOpenRelative, onOpenExternal, onError }: MarkdownViewProps) {
  const toggleTask = useCallback(
    async (line: number, current: boolean): Promise<boolean> => {
      try {
        const result = await call(
          readerChannels.toggleTask,
          {
            request: readerToggleTaskInputSchema,
            response: readerOutcomeSchema(readerFileSchema),
          },
          { path: file.path, line, current },
        )
        if (result.ok) return true
        onError?.(result.error.message)
        return false
      } catch (caught) {
        onError?.(caught instanceof Error ? caught.message : '写入待办状态失败')
        return false
      }
    },
    [file.path, onError],
  )

  const components = useMemo<Components>(
    () => ({
      a: (props) => {
        const value = props.href ?? ''
        const external = /^(https?:|mailto:)/i.test(value)
        return (
          <a
            href={value === '' ? undefined : value}
            title={props.title}
            onClick={(event) => {
              if (value === '' || value.startsWith('#')) return
              event.preventDefault()
              if (external) onOpenExternal(value)
              else onOpenRelative(value)
            }}
          >
            {props.children}
          </a>
        )
      },
      img: (props) => (
        <ReaderImage src={props.src} alt={props.alt} title={props.title} documentPath={file.path} />
      ),
      table: (props) => (
        <div className="reader-table-wrap">
          <table>{props.children}</table>
        </div>
      ),
      li: ({ node, children, ...rest }) => {
        const line = node?.position?.start.line
        const task =
          typeof rest.className === 'string' &&
          rest.className.split(/\s+/).includes('task-list-item')
        if (!task || line === undefined) return <li {...rest}>{children}</li>

        const replaced = replaceTaskCheckbox(children, (checked) => (
          <TaskCheckbox
            key="reader-task-checkbox"
            checked={checked}
            line={line}
            onToggle={toggleTask}
          />
        ))
        return <li {...rest}>{replaced.children}</li>
      },
    }),
    [file.path, onOpenExternal, onOpenRelative, toggleTask],
  )

  return (
    <div className="reader-markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[
          [rehypeSanitize, sanitizeSchema],
          rehypeSlug,
          [rehypeHighlight, { detect: false, ignoreMissing: true }],
        ]}
        components={components}
        skipHtml
      >
        {file.content}
      </ReactMarkdown>
    </div>
  )
}
