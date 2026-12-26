import type { ReactNode } from 'react'

export interface Tab<T extends string> {
  id: T
  name: string
  icon: ReactNode
}

/** Big wooden tabs with a picture on each. The arrow keys move between them. */
export const Tabs = <T extends string>({ label, tabs, open, onPick, children }: { label: string; tabs: readonly Tab<T>[]; open: T; onPick: (id: T) => void; children: ReactNode }) => (
  <>
    <div className="group-tabs big-tabs" role="tablist" aria-label={label} style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}>
      {tabs.map((tab, index) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          id={`tab-${tab.id}`}
          aria-selected={tab.id === open}
          aria-controls="tab-panel"
          tabIndex={tab.id === open ? 0 : -1}
          onClick={() => onPick(tab.id)}
          onKeyDown={(event) => {
            const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
            const next = step && tabs[(index + step + tabs.length) % tabs.length]
            if (!next) return
            onPick(next.id)
            document.getElementById(`tab-${next.id}`)?.focus()
          }}
        >
          {tab.icon}
          {tab.name}
        </button>
      ))}
    </div>
    <div id="tab-panel" role="tabpanel" aria-labelledby={`tab-${open}`} className="tab-panel">
      {children}
    </div>
  </>
)
