import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { useStore } from '@/store/useStore'
import { Button } from '@/components/ui/primitives'

const KEYS: [string, string][] = [
  ['⌘ K / Ctrl K', 'Command palette: jump to a screen, unit or bed'],
  ['Space', 'Play / pause the simulation'],
  ['[  ]', 'Slower / faster simulation speed'],
  ['1 – 5', 'Switch screens'],
  ['T', 'Toggle dark mode'],
  ['W', 'Wall display (auto-cycles every 20 s)'],
  ['?', 'Show this overlay'],
  ['Esc', 'Close drawers, dialogs and wall display'],
]

export function Shortcuts() {
  const open = useStore((s) => s.shortcutsOpen)
  const set = useStore((s) => s.setShortcuts)
  return (
    <Dialog.Root open={open} onOpenChange={set}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-slate-950/40 backdrop-blur-[2px]" />
        <Dialog.Content
          className="glass surface fixed left-1/2 top-1/2 z-[61] w-[92vw] max-w-[460px] -translate-x-1/2 -translate-y-1/2 p-6 shadow-2xl"
          aria-describedby={undefined}
        >
          <div className="mb-4 flex items-center justify-between">
            <Dialog.Title className="text-base font-semibold">Keyboard shortcuts</Dialog.Title>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon" aria-label="Close">
                <X className="h-4 w-4" />
              </Button>
            </Dialog.Close>
          </div>
          <dl className="space-y-2.5">
            {KEYS.map(([k, d]) => (
              <div key={k} className="flex items-center justify-between gap-4 text-[13px]">
                <dd className="text-mute">{d}</dd>
                <dt>
                  <kbd className="num whitespace-nowrap rounded-lg border bg-mute/10 px-2 py-1 text-[11px]">
                    {k}
                  </kbd>
                </dt>
              </div>
            ))}
          </dl>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
