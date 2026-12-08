// Strict, dependency-free parser for the official Search Console Generative AI Search CSV export.
// The report exports one table dimension at a time; callers select Pages, Dates, Countries or Devices.
const DIMENSIONS = ['pages', 'dates', 'countries', 'devices'];

function rowsFromCsv(source) {
  const input = source.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < input.length; index++) {
    const char = input[index];
    if (quoted) {
      if (char === '"' && input[index + 1] === '"') {
        field += '"';
        index++;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"' && field.length === 0) quoted = true;
    else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      row.push(field);
      if (row.some((value) => value.trim() !== '')) rows.push(row);
      row = [];
      field = '';
      if (char === '\r' && input[index + 1] === '\n') index++;
    } else {
      field += char;
    }
  }
  if (quoted) throw new Error('The CSV has an unterminated quoted field.');
  row.push(field);
  if (row.some((value) => value.trim() !== '')) rows.push(row);
  return rows;
}

const headerKey = (value) => String(value ?? '').replace(/^\uFEFF/, '').toLowerCase().replace(/[^a-z0-9]/g, '');
function column(headers, aliases) {
  const accepted = new Set(aliases.map(headerKey));
  return headers.findIndex((header) => accepted.has(headerKey(header)));
}

function metric(value, label) {
  const raw = String(value ?? '').trim();
  if (!raw || raw === '-' || raw === '~' || raw === '—') return 0;
  const percent = raw.endsWith('%');
  const parsed = Number(raw.replace(/,/g, '').replace(/%$/, '').trim());
  if (!Number.isFinite(parsed) || parsed < 0) throw new Error('The CSV contains an invalid ' + label + ' value.');
  return label === 'CTR' ? (percent || parsed > 1 ? parsed / 100 : parsed) : parsed;
}

function validDay(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

function dateKey(value) {
  const raw = String(value ?? '').trim();
  if (/^\d{8}$/.test(raw)) {
    const iso = raw.slice(0, 4) + '-' + raw.slice(4, 6) + '-' + raw.slice(6, 8);
    return validDay(iso) ? iso : null;
  }
  if (validDay(raw)) return raw;
  if (/^\d{4}-\d{2}$/.test(raw)) {
    const month = Number(raw.slice(5, 7));
    return month >= 1 && month <= 12 ? raw : null;
  }
  if (/^\d{4}-W\d{2}$/.test(raw)) {
    const week = Number(raw.slice(6, 8));
    return week >= 1 && week <= 53 ? raw : null;
  }
  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(raw)) {
    const [month, day, year] = raw.split('/').map(Number);
    const iso = String(year).padStart(4, '0') + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0');
    return validDay(iso) ? iso : null;
  }
  if (/[A-Za-z]/.test(raw)) {
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString().slice(0, 10);
  }
  return null;
}

function pageBelongsToProperty(value, property) {
  let url;
  try { url = new URL(value); } catch { return false; }
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) return false;
  if (property.startsWith('sc-domain:')) {
    const domain = property.slice('sc-domain:'.length).toLowerCase();
    return url.hostname.toLowerCase() === domain || url.hostname.toLowerCase().endsWith('.' + domain);
  }
  try {
    const prefix = new URL(property);
    const path = prefix.pathname.endsWith('/') ? prefix.pathname : prefix.pathname + '/';
    return url.origin === prefix.origin && (url.pathname === prefix.pathname || url.pathname.startsWith(path));
  } catch {
    return false;
  }
}

export function parseGoogleGenerativeAiCsv(csv, dimension, property) {
  if (!DIMENSIONS.includes(dimension)) throw new Error('Choose Pages, Dates, Countries or Devices for this CSV.');
  if (typeof csv !== 'string' || !csv.trim()) throw new Error('Choose a non-empty Google Search Console CSV file.');
  if (new TextEncoder().encode(csv).byteLength > 1000000) throw new Error('The CSV is larger than the 1 MB import limit.');
  if (typeof property !== 'string' || !property) throw new Error('Choose an active Search Console property first.');
  const rows = rowsFromCsv(csv);
  const aliases = {
    pages: ['page', 'pages', 'top page', 'top pages', 'url', 'page url'],
    dates: ['date', 'dates', 'day', 'week', 'month', 'date pt'],
    countries: ['country', 'countries', 'top country', 'top countries'],
    devices: ['device', 'devices', 'top device', 'top devices']
  };
  let header = -1;
  let keyColumn = -1;
  let clicksColumn = -1;
  let impressionsColumn = -1;
  let ctrColumn = -1;
  for (let index = 0; index < Math.min(rows.length, 25); index++) {
    const candidate = rows[index];
    const key = column(candidate, aliases[dimension]);
    const clicks = column(candidate, ['clicks']);
    const impressions = column(candidate, ['impressions']);
    const ctr = column(candidate, ['ctr', 'click through rate', 'click-through rate']);
    if (key >= 0 && clicks >= 0 && impressions >= 0 && ctr >= 0) {
      header = index;
      keyColumn = key;
      clicksColumn = clicks;
      impressionsColumn = impressions;
      ctrColumn = ctr;
      break;
    }
  }
  if (header < 0) throw new Error('The CSV headers must include the selected dimension, Clicks, Impressions and CTR.');
  const parsed = new Map();
  for (const row of rows.slice(header + 1)) {
    const rawKey = String(row[keyColumn] ?? '').trim();
    if (!rawKey || rawKey === '-' || rawKey === '~' || rawKey === '—' || /^#/.test(rawKey)) continue;
    if (/^(grand )?total$/i.test(rawKey)) continue;
    if (parsed.size >= 1000 && !parsed.has(rawKey)) throw new Error('The CSV contains more than 1,000 distinct rows. Export a smaller date range or dimension.');
    let key = rawKey;
    if (key.length > 2048) throw new Error('A CSV dimension value is longer than 2,048 characters.');
    if (dimension === 'pages') {
      if (!pageBelongsToProperty(rawKey, property)) throw new Error('A Pages CSV contains a URL outside the selected HTTPS Search Console property.');
      key = new URL(rawKey).href;
    } else if (dimension === 'dates') {
      key = dateKey(rawKey);
      if (!key) throw new Error('The Dates CSV contains a date that is not a supported ISO, month, week or US date value.');
    } else if (dimension === 'devices') {
      key = rawKey.toUpperCase();
      if (!['DESKTOP', 'MOBILE', 'TABLET'].includes(key)) throw new Error('The Devices CSV contains an unsupported device value.');
    }
    const clicks = metric(row[clicksColumn], 'clicks');
    const impressions = metric(row[impressionsColumn], 'impressions');
    const ctr = metric(row[ctrColumn], 'CTR');
    const previous = parsed.get(key);
    if (previous) {
      previous.clicks += clicks;
      previous.impressions += impressions;
      previous.ctr = previous.impressions ? previous.clicks / previous.impressions : 0;
    } else {
      parsed.set(key, {key, ...(dimension === 'dates' ? {date: key} : {}), clicks, impressions, ctr});
    }
  }
  if (!parsed.size) throw new Error('The selected CSV dimension contains no data rows.');
  const result = [...parsed.values()];
  if (dimension === 'dates') result.sort((a, b) => a.key.localeCompare(b.key));
  else result.sort((a, b) => b.impressions - a.impressions || b.clicks - a.clicks || a.key.localeCompare(b.key));
  return result;
}
