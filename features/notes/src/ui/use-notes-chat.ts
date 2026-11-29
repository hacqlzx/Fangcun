/** AI 写作抽屉的 hook。 */

import type { AiChatMessage } from '@fangcun/contracts'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  aiChatSystemPrompt,
  aiConfigProblem,
  aiGenerateDocumentPrompt,
  chatHistoryForRequest,
  looksLikeGeneratedDocument,
  wantsDocumentNote,
} from '../shared/ai'
import type { AiConfigState } from './use-ai-config'

interface UseNotesChatOptions {
  /** 把 AI 回复保存为新笔记；返回错误文案表示失败。 */
  readonly createDocument: (markdown: string) => string | null
}

/** AI 写作抽屉：对话、生成文档与把回复存为新笔记。 */
export function useNotesChat(ai: AiConfigState, { createDocument }: UseNotesChatOptions) {
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<AiChatMessage[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const requestRef = useRef(0)
  const autoDocumentRef = useRef(false)
  const inputRef = useRef<HTMLTextAreaElement | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (open) inputRef.current?.focus()
  }, [open])

  useEffect(() => {
    const element = scrollRef.current
    if (element !== null) element.scrollTop = element.scrollHeight
  }, [messages, loading, generating, error])

  const openChat = useCallback(() => {
    setError(null)
    setOpen(true)
  }, [])

  const closeChat = useCallback(() => {
    requestRef.current += 1
    abortRef.current?.abort()
    abortRef.current = null
    autoDocumentRef.current = false
    setLoading(false)
    setGenerating(false)
    setOpen(false)
  }, [])

  useEffect(
    () => () => {
      requestRef.current += 1
      abortRef.current?.abort()
    },
    [],
  )

  const saveDocument = useCallback(
    (markdown: string) => {
      const failure = createDocument(markdown)
      if (failure !== null) {
        setError(failure)
        return
      }
      autoDocumentRef.current = false
      setMessages([])
      setInput('')
      setOpen(false)
      setError(null)
    },
    [createDocument],
  )

  const send = useCallback(() => {
    const content = input.trim()
    if (content === '' || loading || generating) return
    const problem = aiConfigProblem(ai.service.status, ai.snapshot, ai.readError)
    if (problem !== null) {
      setError(problem)
      return
    }
    if (wantsDocumentNote(content)) autoDocumentRef.current = true

    const previous = messages
    const next: AiChatMessage[] = [...previous, { role: 'user', content }]
    setMessages(next)
    setInput('')
    setError(null)
    setLoading(true)
    requestRef.current += 1
    const requestId = requestRef.current
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    void ai.service.client
      .chat(
        {
          messages: [
            { role: 'system', content: aiChatSystemPrompt },
            ...chatHistoryForRequest(next),
          ],
          temperature: 0.6,
        },
        { timeoutMs: 30_000, signal: controller.signal },
      )
      .then((response) => {
        if (requestId !== requestRef.current) return
        const text = response.content.trim()
        if (text === '') {
          setMessages(previous)
          setInput(content)
          setError('模型没有返回内容，请重试。')
          return
        }
        setMessages([...next, { role: 'assistant', content: text }])
        if (autoDocumentRef.current && looksLikeGeneratedDocument(text)) {
          saveDocument(text)
        }
      })
      .catch((requestError: unknown) => {
        if (requestId !== requestRef.current || controller.signal.aborted) return
        setMessages(previous)
        setInput((current) => (current === '' ? content : current))
        setError(requestError instanceof Error ? requestError.message : String(requestError))
      })
      .finally(() => {
        if (requestId === requestRef.current) setLoading(false)
        if (abortRef.current === controller) abortRef.current = null
      })
  }, [
    ai.service.status,
    ai.service.client,
    ai.snapshot,
    ai.readError,
    input,
    loading,
    generating,
    messages,
    saveDocument,
  ])

  const generate = useCallback(() => {
    if (loading || generating) return
    const lastAssistant = [...messages].reverse().find((message) => message.role === 'assistant')
    if (lastAssistant !== undefined && looksLikeGeneratedDocument(lastAssistant.content)) {
      saveDocument(lastAssistant.content)
      return
    }
    const problem = aiConfigProblem(ai.service.status, ai.snapshot, ai.readError)
    if (problem !== null) {
      setError(problem)
      return
    }
    if (!messages.some((message) => message.role === 'user')) {
      setError('先告诉 AI 你想生成什么文档。')
      return
    }

    setGenerating(true)
    setError(null)
    requestRef.current += 1
    const requestId = requestRef.current
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    void ai.service.client
      .chat(
        {
          messages: [
            { role: 'system', content: aiChatSystemPrompt },
            ...chatHistoryForRequest(messages),
            { role: 'user', content: aiGenerateDocumentPrompt },
          ],
          temperature: 0.4,
        },
        { timeoutMs: 30_000, signal: controller.signal },
      )
      .then((response) => {
        if (requestId !== requestRef.current) return
        const markdown = response.content.trim()
        if (markdown === '') {
          setError('模型没有返回文档内容，请重试。')
          return
        }
        saveDocument(markdown)
      })
      .catch((requestError: unknown) => {
        if (requestId !== requestRef.current || controller.signal.aborted) return
        setError(requestError instanceof Error ? requestError.message : String(requestError))
      })
      .finally(() => {
        if (requestId === requestRef.current) setGenerating(false)
        if (abortRef.current === controller) abortRef.current = null
      })
  }, [
    ai.service.status,
    ai.service.client,
    ai.snapshot,
    ai.readError,
    messages,
    loading,
    generating,
    saveDocument,
  ])

  return {
    open,
    messages,
    input,
    loading,
    generating,
    error,
    inputRef,
    scrollRef,
    setInput,
    openChat,
    closeChat,
    send,
    generate,
    saveDocument,
  }
}
