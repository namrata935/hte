import type { MLCEngine } from '@mlc-ai/web-llm'

export type Provider = 'rules' | 'browser' | 'hf'
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export const BROWSER_MODEL = 'Llama-3.2-1B-Instruct-q4f16_1-MLC'
export const HF_MODEL = 'meta-llama/Llama-3.2-3B-Instruct'

export const webGpuAvailable = (): boolean => typeof navigator !== 'undefined' && 'gpu' in navigator

let engine: MLCEngine | null = null
let loading: Promise<MLCEngine> | null = null

/** Download and initialise Llama in the browser (WebGPU). Cached after the first call. */
export function loadBrowserModel(
  onProgress: (text: string, pct: number) => void,
): Promise<MLCEngine> {
  if (engine) return Promise.resolve(engine)
  if (loading) return loading
  loading = import('@mlc-ai/web-llm')
    .then((m) =>
      m.CreateMLCEngine(BROWSER_MODEL, {
        initProgressCallback: (r) => onProgress(r.text, r.progress),
      }),
    )
    .then((e) => {
      engine = e
      return e
    })
    .finally(() => {
      loading = null
    })
  return loading
}

/** Stream a reply; calls onToken with the accumulated text. */
export async function streamChat(
  provider: Exclude<Provider, 'rules'>,
  messages: ChatMessage[],
  opts: {
    hfToken?: string
    onToken: (text: string) => void
    onProgress: (text: string, pct: number) => void
    signal?: AbortSignal
  },
): Promise<string> {
  let acc = ''
  if (provider === 'browser') {
    const e = await loadBrowserModel(opts.onProgress)
    const stream = await e.chat.completions.create({
      messages,
      stream: true,
      temperature: 0.3,
      max_tokens: 320,
    })
    for await (const chunk of stream) {
      acc += chunk.choices[0]?.delta?.content ?? ''
      opts.onToken(acc)
    }
    return acc
  }
  if (!opts.hfToken) throw new Error('Add your Hugging Face token in settings first.')
  const res = await fetch('https://router.huggingface.co/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${opts.hfToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: HF_MODEL,
      messages,
      stream: true,
      temperature: 0.3,
      max_tokens: 320,
    }),
    signal: opts.signal,
  })
  if (!res.ok || !res.body)
    throw new Error(
      `Hugging Face returned ${res.status}${res.status === 401 ? ' (check your token)' : ''}`,
    )
  const reader = res.body.getReader()
  const dec = new TextDecoder()
  let buf = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buf += dec.decode(value, { stream: true })
    const lines = buf.split('\n')
    buf = lines.pop() ?? ''
    for (const line of lines) {
      const t = line.trim()
      if (!t.startsWith('data:') || t.includes('[DONE]')) continue
      try {
        const j = JSON.parse(t.slice(5)) as { choices?: { delta?: { content?: string } }[] }
        acc += j.choices?.[0]?.delta?.content ?? ''
        opts.onToken(acc)
      } catch {
        /* partial JSON line */
      }
    }
  }
  return acc
}
