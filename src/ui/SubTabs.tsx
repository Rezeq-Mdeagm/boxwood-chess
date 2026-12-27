/** A row of plain wooden tabs, for the sections inside a page. The arrow keys move between them. */
export const SubTabs = <T extends string>({ label, tabs, open, onPick, id }: { label: string; tabs: readonly { id: T; name: string }[]; open: T; onPick: (id: T) => void; id: string }) => (
  <div className="group-tabs sub-tabs" role="tablist" aria-label={label} data-many={tabs.length > 4 || undefined} style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}>
    {tabs.map((tab, index) => (
      <button
        key={tab.id}
        type="button"
        role="tab"
        id={`${id}-${tab.id}`}
        aria-selected={tab.id === open}
        aria-controls={`${id}-panel`}
        tabIndex={tab.id === open ? 0 : -1}
        onClick={() => onPick(tab.id)}
        onKeyDown={(event) => {
          const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
          const next = step && tabs[(index + step + tabs.length) % tabs.length]
          if (!next) return
          onPick(next.id)
          document.getElementById(`${id}-${next.id}`)?.focus()
        }}
      >
        {tab.name}
      </button>
    ))}
  </div>
)
