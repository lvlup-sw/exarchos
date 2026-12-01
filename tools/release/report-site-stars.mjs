const api = 'https://api.github.com';
const headers = {
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2026-03-10',
};

async function get(path) {
  const response = await fetch(api + path, { headers, signal: AbortSignal.timeout(8_000) });
  if (!response.ok) throw new Error(`GitHub star report failed for ${path} (HTTP ${response.status})`);
  return response.json();
}

/** The ID survives the repository rename. */
const repo = await get('/repositories/1128070111');
const history = await get(`/repos/${repo.full_name}/stargazers/history?per_page=8`);

console.log(JSON.stringify({
  source: 'GitHub',
  repository: repo.full_name,
  observedAt: new Date().toISOString(),
  currentStars: repo.stargazers_count,
  starsAddedByWeek: history.map(({ week, total }) => ({
    weekOf: new Date(week * 1000).toISOString().slice(0, 10),
    starsAdded: total,
  })),
}, null, 2));
