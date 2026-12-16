export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

/** Served by https://router.huggingface.co (Hugging Face Inference Providers). */
export const HF_MODEL = 'meta-llama/Llama-3.1-8B-Instruct'

/** Token from a local `.env` (VITE_HF_TOKEN) or one the user pasted into the chat settings. */
export function savedToken(): string {
  const env = (import.meta.env.VITE_HF_TOKEN as string | undefined) ?? ''
  return env || localStorage.getItem('bedflow.hf') || ''
}

/** Stream a reply from Hugging Face; calls onToken with the accumulated text. */
export async function streamChat(
  messages: ChatMessage[],
  opts: { token: string; onToken: (text: string) => void; signal?: AbortSignal },
): Promise<string> {
  const res = await fetch('https://router.huggingface.co/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${opts.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: HF_MODEL,
      messages,
      stream: true,
      temperature: 0.6,
      max_tokens: 700,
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
  let acc = ''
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
