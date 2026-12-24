// The report ranges, in days, offered by the console's Analytics page. Kept in a file with no
// imports: the console bundles it, and it cannot resolve the site Worker's HTTP client
// (web-analytics.js imports @foulfoxhacks/ametherian-http, installed only in astro/).
export const RANGES = [1, 7, 30];
