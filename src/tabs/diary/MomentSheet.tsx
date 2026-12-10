// Center Moment button opens this sheet. Diary slice owns it.
export default function MomentSheet({ onClose }: { onClose: () => void }) {
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet" onClick={e => e.stopPropagation()}>
        <div className="sheet-grip" />
        <h2>New moment</h2>
        <p className="muted">Note, milestone, prompt, photo or voice.</p>
        <button className="btn ghost" onClick={onClose}>Close</button>
      </div>
    </div>
  )
}
