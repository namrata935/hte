import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Bot, Cpu, Send, Settings2, Sparkles, X, Zap } from 'lucide-react'
import { useStore } from '@/store/useStore'
import { SUGGESTIONS, SYSTEM_PROMPT, answer, buildContext, type AssistantAction } from '@/sim'
import {
  BROWSER_MODEL,
  DEFAULT_HF_MODEL,
  HF_MODELS,
  streamChat,
  webGpuAvailable,
  type ChatMessage,
  type Provider,
} from '@/lib/llm'
import { Button } from '@/components/ui/primitives'

interface Msg {
  id: number
  from: 'user' | 'bot'
  text: string
  actions?: AssistantAction[]
}

function Text({ text }: { text: string }) {
  return (
    <>
      {text.split('\n').map((line, i) => (
        <p key={i} className={i ? 'mt-1' : ''}>
          {line
            .split(/(\*\*[^*]+\*\*)/g)
            .map((part, j) =>
              part.startsWith('**') ? <strong key={j}>{part.slice(2, -2)}</strong> : part,
            )}
        </p>
      ))}
    </>
  )
}

export function ChatDock() {
  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')
  const [msgs, setMsgs] = useState<Msg[]>([
    {
      id: 0,
      from: 'bot',
      text: "Hi, I'm the BedFlow assistant. Ask me anything. I know the live hospital data too. (Add a free Hugging Face token in settings to turn on the AI.)",
    },
  ])
  const [provider, setProvider] = useState<Provider>(
    () => (localStorage.getItem('bedflow.llm') as Provider | null) ?? 'hf',
  )
  const [model, setModel] = useState(
    () => localStorage.getItem('bedflow.hfmodel') ?? DEFAULT_HF_MODEL,
  )
  const [token, setToken] = useState(() => localStorage.getItem('bedflow.hf') ?? '')
  const [settings, setSettings] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const end = useRef<HTMLDivElement>(null)
  const go = useStore((s) => s.go)
  const selectBed = useStore((s) => s.selectBed)

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [msgs, open])

  const choose = (p: Provider) => {
    setProvider(p)
    localStorage.setItem('bedflow.llm', p)
  }
  const saveToken = (v: string) => {
    setToken(v)
    localStorage.setItem('bedflow.hf', v)
  }

  const ask = async (text: string) => {
    const sim = useStore.getState().sim
    if (!text.trim() || !sim || busy) return
    setInput('')
    const history = msgs.filter((m) => m.id > 0).slice(-6)
    const base = msgs.length
    const rules = answer(sim, text)
    if (provider === 'hf' && !token) {
      setSettings(true)
      setMsgs((m) => [
        ...m,
        { id: base, from: 'user', text },
        {
          id: base + 1,
          from: 'bot',
          text: `To answer anything, I need a free Hugging Face token (huggingface.co/settings/tokens, enable "Make calls to Inference Providers"). Paste it in settings above.\n\nQuick answer meanwhile: ${rules.text}`,
          actions: rules.actions,
        },
      ])
      return
    }
    if (provider === 'rules') {
      setMsgs((m) => [
        ...m,
        { id: base, from: 'user', text },
        { id: base + 1, from: 'bot', text: rules.text, actions: rules.actions },
      ])
      return
    }
    setMsgs((m) => [
      ...m,
      { id: base, from: 'user', text },
      { id: base + 1, from: 'bot', text: '…' },
    ])
    setBusy('Thinking…')
    const prompt: ChatMessage[] = [
      { role: 'system', content: `${SYSTEM_PROMPT}\n\nLIVE SNAPSHOT:\n${buildContext(sim)}` },
      ...history.map((m): ChatMessage => ({
        role: m.from === 'user' ? 'user' : 'assistant',
        content: m.text,
      })),
      { role: 'user', content: text },
    ]
    const set = (txt: string, actions?: AssistantAction[]) =>
      setMsgs((m) => m.map((x) => (x.id === base + 1 ? { ...x, text: txt, actions } : x)))
    try {
      const out = await streamChat(provider, prompt, {
        hfToken: token,
        hfModel: model,
        onToken: (tk) => set(tk),
        onProgress: (tx, pct) =>
          setBusy(`Loading model… ${Math.round(pct * 100)}% (${tx.slice(0, 60)})`),
      })
      set(out.trim() || rules.text, rules.actions)
    } catch (e) {
      set(
        `${e instanceof Error ? e.message : 'The model failed.'}\n\nQuick answer instead: ${rules.text}`,
        rules.actions,
      )
    } finally {
      setBusy(null)
    }
  }
  const run = (a: AssistantAction) => {
    if (a.route) go(a.route)
    if (a.bedId) selectBed(a.bedId)
    setOpen(false)
  }

  return (
    <div className="fixed bottom-20 right-4 z-40 lg:bottom-6 lg:right-6" data-no-print>
      <AnimatePresence>
        {open && (
          <motion.section
            role="dialog"
            aria-label="BedFlow assistant"
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.2 }}
            className="glass surface absolute bottom-16 right-0 flex h-[520px] max-h-[75vh] w-[calc(100vw-2rem)] max-w-[380px] flex-col overflow-hidden shadow-2xl"
          >
            <header className="flex items-center gap-2.5 border-b px-4 py-3">
              <span className="brand-grad grid h-8 w-8 place-items-center rounded-xl text-white">
                <Sparkles className="h-4 w-4" aria-hidden />
              </span>
              <div className="flex-1 leading-tight">
                <p className="text-sm font-semibold">Assistant</p>
                <p className="flex items-center gap-1 text-[11px] text-mute">
                  {provider === 'rules' ? (
                    <>
                      <Zap className="h-3 w-3" aria-hidden />
                      Quick answers
                    </>
                  ) : (
                    <>
                      <Cpu className="h-3 w-3" aria-hidden />
                      {provider === 'browser'
                        ? 'Llama 3.2 1B (in browser)'
                        : `Hugging Face · ${model.split('/')[1]}`}
                    </>
                  )}
                </p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setSettings((v) => !v)}
                aria-label="Assistant settings"
                aria-expanded={settings}
              >
                <Settings2 className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setOpen(false)}
                aria-label="Close assistant"
              >
                <X className="h-4 w-4" />
              </Button>
            </header>
            {settings && (
              <div className="space-y-2 border-b bg-mute/[0.04] p-3 text-[12px]">
                {(
                  [
                    ['rules', 'Quick answers', 'Hospital questions only, instant, offline'],
                    [
                      'browser',
                      'Llama in your browser',
                      webGpuAvailable()
                        ? `${BROWSER_MODEL}: free, private, ~0.7 GB one-time download`
                        : 'Needs a WebGPU browser (recent Chrome or Edge)',
                    ],
                    ['hf', 'Hugging Face AI (ask anything)', 'Best answers. Needs a free token'],
                  ] as [Provider, string, string][]
                ).map(([v, label, hint]) => (
                  <label key={v} className="flex cursor-pointer items-start gap-2">
                    <input
                      type="radio"
                      name="llm"
                      checked={provider === v}
                      onChange={() => choose(v)}
                      disabled={v === 'browser' && !webGpuAvailable()}
                      className="mt-0.5"
                    />
                    <span>
                      <span className="font-medium">{label}</span>
                      <br />
                      <span className="text-mute">{hint}</span>
                    </span>
                  </label>
                ))}
                {provider === 'hf' && (
                  <select
                    value={model}
                    onChange={(e) => {
                      setModel(e.target.value)
                      localStorage.setItem('bedflow.hfmodel', e.target.value)
                    }}
                    aria-label="Hugging Face model"
                    className="h-8 w-full rounded-lg border bg-card px-2"
                  >
                    {HF_MODELS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                )}
                {provider === 'hf' && (
                  <input
                    type="password"
                    value={token}
                    onChange={(e) => saveToken(e.target.value)}
                    placeholder="hf_… (stored only in this browser)"
                    aria-label="Hugging Face token"
                    className="h-8 w-full rounded-lg border bg-card px-2 outline-none focus-visible:ring-2 focus-visible:ring-info"
                  />
                )}
              </div>
            )}
            <div className="scroll-thin flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
              {msgs.map((m) => (
                <div
                  key={m.id}
                  className={m.from === 'user' ? 'flex justify-end' : 'flex justify-start'}
                >
                  <div
                    className={
                      m.from === 'user'
                        ? 'brand-grad max-w-[85%] rounded-2xl rounded-br-md px-3 py-2 text-[13px] text-white'
                        : 'max-w-[90%] rounded-2xl rounded-bl-md border bg-card px-3 py-2 text-[13px]'
                    }
                  >
                    <Text text={m.text} />
                    {m.actions && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {m.actions.map((a) => (
                          <Button
                            key={a.label}
                            size="sm"
                            className="h-7 text-[11px]"
                            onClick={() => run(a)}
                          >
                            {a.label}
                          </Button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {msgs.length === 1 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      onClick={() => void ask(s)}
                      className="rounded-full border px-2.5 py-1 text-[11px] text-mute transition-colors hover:bg-mute/10 hover:text-fg"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
              {busy && <p className="text-[11px] text-mute">{busy}</p>}
              <div ref={end} />
            </div>
            <form
              className="flex gap-2 border-t p-3"
              onSubmit={(e) => {
                e.preventDefault()
                ask(input)
              }}
            >
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={
                  provider === 'rules'
                    ? 'Ask about beds, units, delays…'
                    : 'Ask me anything about the hospital…'
                }
                aria-label="Message"
                className="h-9 flex-1 rounded-xl border bg-card px-3 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-info"
              />
              <Button
                type="submit"
                variant="primary"
                size="icon"
                aria-label="Send"
                disabled={!!busy}
              >
                <Send className="h-4 w-4" />
              </Button>
            </form>
          </motion.section>
        )}
      </AnimatePresence>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? 'Close assistant' : 'Open assistant'}
        aria-expanded={open}
        className="brand-grad grid h-13 w-13 place-items-center rounded-full text-white shadow-[0_10px_28px_-6px_rgba(20,184,166,0.7)] transition-transform hover:scale-105 active:scale-95"
        style={{ height: 52, width: 52 }}
      >
        {open ? <X className="h-5 w-5" /> : <Bot className="h-6 w-6" />}
      </button>
    </div>
  )
}
