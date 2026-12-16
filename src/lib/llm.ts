import type { MLCEngine } from '@mlc-ai/web-llm'

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

/** Llama runs fully in the browser via WebLLM + WebGPU: no server, no account, no API key. */
export const MODELS = [
  { id: 'Llama-3.2-3B-Instruct-q4f16_1-MLC', label: 'Llama 3.2 3B', size: '~2 GB' },
  { id: 'Llama-3.2-1B-Instruct-q4f16_1-MLC', label: 'Llama 3.2 1B', size: '~0.7 GB' },
] as const

export const webGpuAvailable = (): boolean => typeof navigator !== 'undefined' && 'gpu' in navigator

/** Llama's compiled WebGPU kernels need 10 storage buffers per shader stage. */
const NEEDED_STORAGE_BUFFERS = 10

/** Returns a human-readable problem with this browser/GPU, or null if Llama should be able to run. */
export async function gpuProblem(): Promise<string | null> {
  if (!webGpuAvailable()) return 'This browser has no WebGPU. Open the app in Google Chrome.'
  try {
    const nav = navigator as Navigator & {
      gpu: {
        requestAdapter: () => Promise<{
          limits: { maxStorageBuffersPerShaderStage: number }
        } | null>
      }
    }
    const adapter = await nav.gpu.requestAdapter()
    if (!adapter)
      return 'No usable GPU was found for WebGPU. Try Google Chrome with hardware acceleration on.'
    const have = adapter.limits.maxStorageBuffersPerShaderStage
    if (have < NEEDED_STORAGE_BUFFERS)
      return `This browser's WebGPU allows ${have} storage buffers per shader but Llama needs ${NEEDED_STORAGE_BUFFERS}. Open the app in Google Chrome (not Safari or Firefox) and update it.`
  } catch {
    /* let the real load report any error */
  }
  return null
}

let engine: MLCEngine | null = null
let loading: Promise<MLCEngine> | null = null
let loadedLabel = ''

export const loadedModel = (): string => loadedLabel

/** Download (first time only, then cached by the browser) and start Llama. Falls back to the smaller model. */
export function loadModel(onProgress: (text: string, pct: number) => void): Promise<MLCEngine> {
  if (engine) return Promise.resolve(engine)
  if (loading) return loading
  loading = import('@mlc-ai/web-llm')
    .then(async (m) => {
      let lastError: unknown
      for (const model of MODELS) {
        try {
          const e = await m.CreateMLCEngine(model.id, {
            initProgressCallback: (r) => onProgress(`${model.label}: ${r.text}`, r.progress),
          })
          loadedLabel = model.label
          return e
        } catch (err) {
          lastError = err
        }
      }
      throw lastError instanceof Error ? lastError : new Error('Could not load Llama')
    })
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
  messages: ChatMessage[],
  opts: { onToken: (text: string) => void; onProgress: (text: string, pct: number) => void },
): Promise<string> {
  const e = await loadModel(opts.onProgress)
  const stream = await e.chat.completions.create({
    messages,
    stream: true,
    temperature: 0.6,
    max_tokens: 500,
  })
  let acc = ''
  for await (const chunk of stream) {
    acc += chunk.choices[0]?.delta?.content ?? ''
    opts.onToken(acc)
  }
  return acc
}
