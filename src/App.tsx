const features = [
  ['Moments, live', 'Notes, photos and voice in one timeline'],
  ['Commits come in by themselves', 'Your repo writes the diary with you'],
  ['Ask AI about your night', 'Search by meaning, even across languages'],
  ['People you met', 'Scan a badge, keep the connection'],
]

export default function App() {
  return (
    <main className="landing">
      <img className="logo" src="/favicon.svg" alt="Hackathon Diary" />
      <h1>Hackathon <span>Diary</span></h1>
      <p className="tag">Your hackathon, replayed as your portfolio.</p>
      <ul className="feats">
        {features.map(([t, s]) => (
          <li key={t}>
            <span className="dot grad" />
            <span><b>{t}</b><small>{s}</small></span>
          </li>
        ))}
      </ul>
      <button className="btn grad" disabled>Opening at Builder Day NYC…</button>
      <p className="foot">
        Built live with Claude Code at Supabase Builder Day NYC · by{' '}
        <a href="https://github.com/revali-2019/rbee-supabase">Aether Technology Services</a>
      </p>
    </main>
  )
}
