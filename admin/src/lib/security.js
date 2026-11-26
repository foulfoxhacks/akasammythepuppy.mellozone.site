// How the Security page groups the watch's findings (astro/worker/src/security-watch.js): NVD's CVSS
// rating where there is one, otherwise the advisory's own, with MODERATE read as medium.
export const SEVERITIES = [
  {key: 'critical', label: 'Critical'},
  {key: 'high', label: 'High'},
  {key: 'medium', label: 'Medium'},
  {key: 'low', label: 'Low'},
  {key: 'unrated', label: 'Unrated'}
];

export function findingSeverity(finding) {
  const raw = String(finding?.nvd?.severity ?? finding?.severity ?? '').toLowerCase();
  if (raw === 'moderate') return 'medium';
  return ['critical', 'high', 'medium', 'low'].includes(raw) ? raw : 'unrated';
}

export function severityCounts(findings = []) {
  const counts = Object.fromEntries(SEVERITIES.map((level) => [level.key, 0]));
  for (const finding of findings) counts[findingSeverity(finding)] += 1;
  return counts;
}
