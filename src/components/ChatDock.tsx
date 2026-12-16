import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Bot, Send, Sparkles, X } from 'lucide-react'
import { useStore } from '@/store/useStore'
import { SUGGESTIONS, SYSTEM_PROMPT, answer, buildContext, type AssistantAction } from '@/sim'
import { loadedModel, streamChat, webGpuAvailable, type ChatMessage } from '@/lib/llm'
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
  const [status, setStatus] = useState<string | null>(null)
  const [model, setModel] = useState('')
  const [msgs, setMsgs] = useState<Msg[]>([
    {
      id: 0,
      from: 'bot',
      text: 'Hi! Ask me anything. I also know the live hospital data. (The first answer downloads Llama once.)',
    },
  ])
  const end = useRef<HTMLDivElement>(null)
  const go = useStore((s) => s.go)
  const selectBed = useStore((s) => s.selectBed)
  const busy = status !== null

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [msgs, open, status])

  const ask = async (text: string) => {
    const sim = useStore.getState().sim
    if (!text.trim() || !sim || busy) return
    setInput('')
    const history = msgs.filter((m) => m.id > 0).slice(-8)
    const base = msgs.length
    const rules = answer(sim, text)

    if (!webGpuAvailable()) {
      setMsgs((m) => [
        ...m,
        { id: base, from: 'user', text },
        {
          id: base + 1,
          from: 'bot',
          text: `Llama needs WebGPU, which this browser doesn't have. Open the app in a recent Chrome or Edge.\n\nQuick answer instead: ${rules.text}`,
          actions: rules.actions,
        },
      ])
      return
    }

    setMsgs((m) => [
      ...m,
      { id: base, from: 'user', text },
      { id: base + 1, from: 'bot', text: '…' },
    ])
    setStatus('Starting Llama…')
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
      const out = await streamChat(prompt, {
        onToken: (tk) => {
          setStatus('Thinking…')
          set(tk)
        },
        onProgress: (tx, pct) =>
          setStatus(
            `${tx.slice(0, 70)} (${Math.round(pct * 100)}%). First time only, then cached.`,
          ),
      })
      setModel(loadedModel())
      set(out.trim() || rules.text, rules.actions)
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'The model failed to run.'
      set(`${msg}\n\nQuick answer instead: ${rules.text}`, rules.actions)
    } finally {
      setStatus(null)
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
                <p className="text-[11px] text-mute">{model || 'Llama'} · runs in your browser</p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setOpen(false)}
                aria-label="Close assistant"
              >
                <X className="h-4 w-4" />
              </Button>
            </header>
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
              {status && <p className="text-[11px] text-mute">{status}</p>}
              <div ref={end} />
            </div>
            <form
              className="flex gap-2 border-t p-3"
              onSubmit={(e) => {
                e.preventDefault()
                void ask(input)
              }}
            >
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask me anything…"
                aria-label="Message"
                className="h-9 flex-1 rounded-xl border bg-card px-3 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-info"
              />
              <Button type="submit" variant="primary" size="icon" aria-label="Send" disabled={busy}>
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
        className="brand-grad grid place-items-center rounded-full text-white shadow-[0_10px_28px_-6px_rgba(20,184,166,0.7)] transition-transform hover:scale-105 active:scale-95"
        style={{ height: 52, width: 52 }}
      >
        {open ? <X className="h-5 w-5" /> : <Bot className="h-6 w-6" />}
      </button>
    </div>
  )
}
