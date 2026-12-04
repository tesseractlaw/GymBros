/* =====================================================
   GYM BROS: scoreboard storage
   Uses the shared Supabase table when SCOREBOARD.url is set,
   otherwise this browser's local storage.
   ===================================================== */

const Scores = (() => {
  const LOCAL_KEY = 'gym-bros-runs';
  const online = () => !!(SCOREBOARD.url && SCOREBOARD.anonKey);
  const headers = () => ({
    apikey: SCOREBOARD.anonKey,
    Authorization: 'Bearer ' + SCOREBOARD.anonKey,
    'Content-Type': 'application/json'
  });

  function readLocal() {
    try { return JSON.parse(localStorage.getItem(LOCAL_KEY) || '[]'); } catch (e) { return []; }
  }
  function writeLocal(runs) {
    try { localStorage.setItem(LOCAL_KEY, JSON.stringify(runs.slice(-500))); } catch (e) {}
  }

  async function list() {
    if (online()) {
      try {
        const r = await fetch(`${SCOREBOARD.url}/rest/v1/${SCOREBOARD.table}?select=fighter,score,fights_won,champion,difficulty,created_at&order=score.desc&limit=500`, { headers: headers() });
        if (!r.ok) throw new Error(r.status);
        return { runs: await r.json(), where: 'online' };
      } catch (e) {
        return { runs: readLocal(), where: 'local', error: true };
      }
    }
    return { runs: readLocal(), where: 'local' };
  }

  async function save(run) {
    const row = { ...run, created_at: new Date().toISOString() };
    const local = readLocal(); local.push(row); writeLocal(local);
    if (!online()) return 'local';
    try {
      const r = await fetch(`${SCOREBOARD.url}/rest/v1/${SCOREBOARD.table}`, {
        method: 'POST', headers: { ...headers(), Prefer: 'return=minimal' },
        body: JSON.stringify({ fighter: run.fighter, score: run.score, fights_won: run.fights_won, champion: run.champion, difficulty: run.difficulty })
      });
      if (!r.ok) throw new Error(r.status);
      return 'online';
    } catch (e) { return 'local'; }
  }

  // per-fighter summary
  function summarise(runs) {
    return FIGHTERS.map(f => {
      const mine = runs.filter(r => r.fighter === f.id);
      return {
        fighter: f,
        runs: mine.length,
        titles: mine.filter(r => r.champion).length,
        fightsWon: mine.reduce((a, r) => a + (r.fights_won || 0), 0),
        best: mine.reduce((a, r) => Math.max(a, r.score || 0), 0)
      };
    }).sort((a, b) => b.titles - a.titles || b.best - a.best);
  }

  return { list, save, summarise, online };
})();
