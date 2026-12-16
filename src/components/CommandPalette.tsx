import { useEffect, useMemo, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import {
  BedDouble,
  Compass,
  Keyboard,
  LayoutGrid,
  Moon,
  Pause,
  Search,
  Tv,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import { useStore } from '@/store/useStore'
import { STATE_META, UNITS } from '@/sim'
import { NAV } from '@/components/layout/Sidebar'
import { cn } from '@/lib/utils'

interface Item {
  id: string
  group: string
  label: string
  hint?: string
  icon: LucideIcon
  run: () => void
}

function Body({ open, setOpen }: { open: boolean; setOpen: (o: boolean) => void }) {
  const sim = useStore((s) => s.sim)
  const [q, setQ] = useState('')
  const [idx, setIdx] = useState(0)
  const listRef = useRef<HTMLUListElement>(null)

  const items = useMemo<Item[]>(() => {
    const st = useStore.getState()
    const close = () => st.setPalette(false)
    const out: Item[] = NAV.map((n) => ({
      id: `p-${n.route}`,
      group: 'Go to',
      label: n.label,
      hint: n.key,
      icon: n.icon,
      run: () => {
        close()
        st.go(n.route)
      },
    }))
    for (const u of UNITS)
      out.push({
        id: `u-${u.id}`,
        group: 'Units',
        label: u.name,
        hint: `${u.beds} beds`,
        icon: LayoutGrid,
        run: () => {
          close()
          st.go('command')
          setTimeout(() => {
            const el = document.querySelector(`section[aria-label="${u.name}"]`)
            el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
            el?.animate(
              [
                { outline: '2px solid #14B8A6', outlineOffset: '8px' },
                { outline: '2px solid transparent', outlineOffset: '8px' },
              ],
              { duration: 1400 },
            )
          }, 260)
        },
      })
    if (sim && q.trim().length > 0)
      for (const b of sim.beds)
        out.push({
          id: `b-${b.id}`,
          group: 'Beds',
          label: b.label,
          hint: STATE_META[b.state].label,
          icon: BedDouble,
          run: () => {
            close()
            st.selectBed(b.id)
          },
        })
    out.push(
      {
        id: 'a-surge',
        group: 'Actions',
        label: 'Trigger ED surge',
        icon: Zap,
        run: () => {
          close()
          st.surge()
        },
      },
      {
        id: 'a-play',
        group: 'Actions',
        label: 'Play / pause simulation',
        hint: 'Space',
        icon: Pause,
        run: () => {
          close()
          st.togglePlay()
        },
      },
      {
        id: 'a-theme',
        group: 'Actions',
        label: 'Toggle dark mode',
        hint: 'T',
        icon: Moon,
        run: () => {
          close()
          st.toggleTheme()
        },
      },
      {
        id: 'a-wall',
        group: 'Actions',
        label: 'Wall display mode',
        hint: 'W',
        icon: Tv,
        run: () => {
          close()
          st.setWall(true)
        },
      },
      {
        id: 'a-tour',
        group: 'Actions',
        label: 'Restart guided tour',
        icon: Compass,
        run: () => {
          close()
          st.go('command')
          st.setTour(0)
        },
      },
      {
        id: 'a-keys',
        group: 'Actions',
        label: 'Keyboard shortcuts',
        hint: '?',
        icon: Keyboard,
        run: () => {
          close()
          st.setShortcuts(true)
        },
      },
    )
    const needle = q.trim().toLowerCase()
    const filtered = needle
      ? out.filter((i) => `${i.label} ${i.group} ${i.hint ?? ''}`.toLowerCase().includes(needle))
      : out
    return filtered.slice(0, 40)
  }, [q, sim?.beds.length, open]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [idx])

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setIdx((i) => Math.min(items.length - 1, i + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setIdx((i) => Math.max(0, i - 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      items[idx]?.run()
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-slate-950/40 backdrop-blur-[2px]" />
        <Dialog.Content
          className="glass surface fixed left-1/2 top-[14vh] z-[61] w-[92vw] max-w-[560px] -translate-x-1/2 overflow-hidden shadow-2xl"
          aria-describedby={undefined}
        >
          <Dialog.Title className="sr-only">Command palette</Dialog.Title>
          <div className="flex items-center gap-3 border-b px-4">
            <Search className="h-4 w-4 text-mute" aria-hidden />
            <input
              autoFocus
              value={q}
              onChange={(e) => {
                setQ(e.target.value)
                setIdx(0)
              }}
              onKeyDown={onKey}
              placeholder="Jump to a screen, unit or bed (try “card” or “MS-A-07”)…"
              className="h-12 flex-1 bg-transparent text-sm outline-none placeholder:text-mute"
              aria-label="Search"
            />
            <kbd className="num rounded-md border px-1.5 py-0.5 text-[10px] text-mute">esc</kbd>
          </div>
          <ul ref={listRef} className="scroll-thin max-h-[52vh] overflow-y-auto p-2" role="listbox">
            {items.length === 0 && (
              <li className="px-3 py-8 text-center text-sm text-mute">No matches for “{q}”.</li>
            )}
            {items.map((it, i) => {
              const head = i === 0 || items[i - 1].group !== it.group
              return (
                <li key={it.id} role="presentation">
                  {head && <div className="label px-3 pb-1 pt-2">{it.group}</div>}
                  <button
                    role="option"
                    aria-selected={i === idx}
                    data-active={i === idx}
                    onMouseEnter={() => setIdx(i)}
                    onClick={it.run}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-[13px]',
                      i === idx ? 'bg-brand-teal/10 text-fg' : 'text-fg/80',
                    )}
                  >
                    <it.icon className="h-4 w-4 shrink-0 text-mute" aria-hidden />
                    <span className="flex-1 truncate">{it.label}</span>
                    {it.hint && <span className="num text-[11px] text-mute">{it.hint}</span>}
                  </button>
                </li>
              )
            })}
          </ul>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export function CommandPalette() {
  const open = useStore((s) => s.paletteOpen)
  const setOpen = useStore((s) => s.setPalette)
  // remount the body each time it opens so the query and selection start fresh
  return open ? <Body open setOpen={setOpen} /> : null
}
