export default function Home() {
  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: '2rem', maxWidth: 640 }}>
      <h1>Scout</h1>
      <p>Prospecting and enrichment pipeline. This service is API-first.</p>
      <ul>
        <li>
          <code>POST /api/scout/run</code> — {'{ query, area, limit }'}: discovery + enrichment
        </li>
        <li>
          <code>GET /api/scout/export?area=…</code> — enriched list as CSV
        </li>
      </ul>
    </main>
  );
}
