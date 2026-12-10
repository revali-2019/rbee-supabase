// Events sheet, opened from the event pill in the header. Events slice owns it.
export default function Events({ onClose }: { onClose: () => void }) {
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet" onClick={e => e.stopPropagation()}>
        <div className="sheet-grip" />
        <h2>Events</h2>
        <p className="muted">Now, coming and past events. Check in by code.</p>
        <button className="btn ghost" onClick={onClose}>Close</button>
      </div>
    </div>
  )
}
