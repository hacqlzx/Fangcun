/** 页头 AI 总结流程的 hook。 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { type AiSummaryState, aiConfigProblem } from '../shared/ai'
import type { AiConfigState } from './use-ai-config'

/** 页头 AI 总结弹窗的状态与请求流程。 */
export function useNotesSummary(ai: AiConfigState) {
  const [summary, setSummary] = useState<AiSummaryState | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const requestRef = useRef(0)
  const sourceRef = useRef<{ title: string; markdown: string } | null>(null)

  const close = useCallback(() => {
    requestRef.current += 1
    abortRef.current?.abort()
    abortRef.current = null
    setSummary(null)
  }, [])

  const start = useCallback(
    (title: string, markdown: string) => {
      const source = { title: title.trim() || '无标题笔记', markdown }
      sourceRef.current = source
      requestRef.current += 1
      const requestId = requestRef.current
      abortRef.current?.abort()
      abortRef.current = null

      const fail = (message: string) => {
        setSummary({
          title: source.title,
          status: 'error',
          content: '',
          error: message,
          model: ai.snapshot?.active?.model ?? '',
          truncated: false,
        })
      }

      const text = markdown.trim()
      if (text === '') {
        fail('当前笔记还没有可总结的内容。')
        return
      }
      const problem = aiConfigProblem(ai.service.status, ai.snapshot, ai.readError)
      if (problem !== null) {
        fail(problem)
        return
      }
      const model = ai.snapshot?.active?.model.trim() ?? ''

      const maxChars = 18_000
      const truncated = text.length > maxChars
      const body = truncated ? text.slice(0, maxChars) : text
      const controller = new AbortController()
      abortRef.current = controller
      setSummary({
        title: source.title,
        status: 'loading',
        content: '',
        error: '',
        model,
        truncated,
      })

      const system =
        '你是方寸笔记的文档总结助手。请用中文总结用户给出的笔记：先用一句话概括全文，再用 3 到 6 条要点列出关键信息。只依据原文，不要补充原文没有的内容；输出纯文本，不要使用 Markdown 标记，总字数控制在 250 字以内。'
      const user = `标题：${source.title.slice(0, 200)}\n\n${body}`

      void ai.service.client
        .chat(
          {
            messages: [
              { role: 'system', content: system },
              { role: 'user', content: user },
            ],
            temperature: 0.2,
          },
          { timeoutMs: 30_000, signal: controller.signal },
        )
        .then((response) => {
          if (requestId !== requestRef.current) return
          const content = response.content.trim()
          if (content === '') {
            setSummary({
              title: source.title,
              status: 'error',
              content: '',
              error: '模型没有返回内容，请重试。',
              model: response.model || model,
              truncated,
            })
            return
          }
          setSummary({
            title: source.title,
            status: 'done',
            content,
            error: '',
            model: response.model || model,
            truncated,
          })
        })
        .catch((error: unknown) => {
          if (requestId !== requestRef.current || controller.signal.aborted) return
          setSummary({
            title: source.title,
            status: 'error',
            content: '',
            error: error instanceof Error ? error.message : String(error),
            model,
            truncated,
          })
        })
        .finally(() => {
          if (abortRef.current === controller) abortRef.current = null
        })
    },
    [ai.service.status, ai.service.client, ai.snapshot, ai.readError],
  )

  const retry = useCallback(() => {
    const source = sourceRef.current
    if (source !== null) start(source.title, source.markdown)
  }, [start])

  useEffect(
    () => () => {
      requestRef.current += 1
      abortRef.current?.abort()
    },
    [],
  )

  return { summary, start, retry, close }
}
