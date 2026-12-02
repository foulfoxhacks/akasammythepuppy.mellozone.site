// The site's core records (docs/control-center-blueprint.md): Sammy's identity, his official
// accounts, the milestones on the public timeline and each project's releases.
//
// They are JSON files in the repository, so the static build renders them into HTML (AGENTS.md
// rule 8) and every change is a commit with its own history, exactly like a post. The console edits
// them through the site Worker, which reads and commits them with Sammy's own GitHub sign-in
// (github-content.js); this module is the one place that says what a valid record is. The Worker
// checks every save with it, the console builds its forms from it, the build's pages format dates
// and labels with it, and tools/test-records.mjs holds the committed files to it.
//
// It imports nothing, so the Worker, the console and the Astro build can all load it.

export const RECORD_FILES = {
  identity: 'astro/src/data/identity.json',
  accounts: 'astro/src/data/accounts.json',
  milestones: 'astro/src/data/milestones.json',
  releases: 'astro/src/data/projects.json'
};

// What each choice means. The account statuses are the blueprint's labels (section 4.2); the
// public directory shows the line under each one.
export const ACCOUNT_STATUSES = [
  {id: 'official', label: 'Official', line: 'Sammy’s own account.'},
  {id: 'community', label: 'Community', line: 'Run for Mello Zone, the community Sammy founded.'},
  {id: 'secondary', label: 'Secondary', line: 'Sammy’s own, used less often or for alternate posts.'},
  {id: 'archived', label: 'Archived', line: 'Sammy’s, no longer in use.'},
  {id: 'unverified', label: 'Unverified', line: 'Not confirmed as Sammy’s. Don’t trust it until it is.'}
];
// The same groups, in the same order, as the Connect page.
export const ACCOUNT_GROUPS = [
  {id: 'watch', label: 'Watch'},
  {id: 'post', label: 'Post'},
  {id: 'elsewhere', label: 'Elsewhere'},
  {id: 'professional', label: 'Professional'},
  {id: 'build', label: 'Build'},
  {id: 'listen', label: 'Listen'},
  {id: 'community', label: 'Community'}
];
export const VERIFICATION_METHODS = [
  {id: 'owner', label: 'Owner confirmation'},
  {id: 'platform', label: 'Platform verification'}
];
export const MILESTONE_CATEGORIES = [
  {id: 'story', label: 'Story'},
  {id: 'community', label: 'Community'},
  {id: 'launch', label: 'Launch'},
  {id: 'release', label: 'Release'},
  {id: 'event', label: 'Event'},
  {id: 'collaboration', label: 'Collaboration'},
  {id: 'achievement', label: 'Achievement'}
];
export const DATE_PRECISIONS = [
  {id: 'day', label: 'Day'},
  {id: 'month', label: 'Month'},
  {id: 'year', label: 'Year'}
];
export const VISIBILITIES = [
  {id: 'public', label: 'On the site'},
  {id: 'hidden', label: 'Hidden: kept in the repository, left off the site'}
];
export const RELEASE_CHANNELS = [
  {id: 'stable', label: 'Stable'},
  {id: 'prerelease', label: 'Pre-release'}
];

const labelOf = (list, id) => list.find((item) => item.id === id)?.label ?? id;
export const accountStatusLabel = (id) => labelOf(ACCOUNT_STATUSES, id);
export const categoryLabel = (id) => labelOf(MILESTONE_CATEGORIES, id);
export const channelLabel = (id) => labelOf(RELEASE_CHANNELS, id);
export const methodLabel = (id) => labelOf(VERIFICATION_METHODS, id);

// ---------------------------------------------------------------------------------- the kinds

const ids = (list) => list.map((item) => item.id);

/**
 * The record kinds. `fields` drive the console's form and the checks here. A field's `type` is
 * text, textarea, url, link (an https address or a path on this site), date, choice or lines (one
 * value a line). `new` fields are asked for only when an item is added.
 */
export const KINDS = {
  identity: {
    label: 'Identity',
    singular: 'identity',
    single: true,
    intro: 'The names and biographies the site uses for Sammy. The Accounts page on the site lists the names; Press keeps its own approved copy of the bios until it reads them from here.',
    fields: [
      {name: 'canonicalName', label: 'Published name', type: 'text', required: true, max: 80},
      {name: 'handle', label: 'Creator handle', type: 'text', required: true, max: 60},
      {name: 'aliases', label: 'Also known as', type: 'lines', max: 80, items: 12, help: 'One name a line. Only names Sammy publishes.'},
      {name: 'descriptors', label: 'What Sammy does', type: 'text', max: 160, help: 'The line under the name, as on the Press page.'},
      {name: 'quickBio', label: 'Quick bio', type: 'textarea', required: true, max: 900},
      {name: 'fullBio', label: 'Full bio', type: 'textarea', max: 4000, help: 'Leave a blank line between paragraphs.'}
    ]
  },
  accounts: {
    label: 'Accounts',
    singular: 'account',
    intro: 'Every account the site lists as Sammy’s, with its status and when it was last checked. The public Accounts page is built from this list.',
    fields: [
      {name: 'platform', label: 'Platform', type: 'text', required: true, max: 40},
      {name: 'handle', label: 'Handle or name', type: 'text', required: true, max: 80},
      {name: 'url', label: 'Profile address', type: 'url', required: true, max: 300},
      {name: 'purpose', label: 'What it’s for', type: 'textarea', max: 300},
      {name: 'group', label: 'Group', type: 'choice', required: true, options: ACCOUNT_GROUPS},
      {name: 'status', label: 'Status', type: 'choice', required: true, options: ACCOUNT_STATUSES},
      {name: 'verified', label: 'Last verified', type: 'date', help: 'The day Sammy last confirmed the account is his. Leave empty if it hasn’t been checked.'},
      {name: 'method', label: 'How it was verified', type: 'choice', options: VERIFICATION_METHODS, empty: 'Not recorded'}
    ]
  },
  milestones: {
    label: 'Milestones',
    singular: 'milestone',
    intro: 'The entries on the public timeline. Releases are added to the timeline from the project records, so they aren’t repeated here.',
    fields: [
      {name: 'date', label: 'Date', type: 'text', required: true, max: 10, help: 'YYYY, YYYY-MM or YYYY-MM-DD, matching the precision.'},
      {name: 'precision', label: 'Date precision', type: 'choice', required: true, options: DATE_PRECISIONS},
      {name: 'title', label: 'Title', type: 'text', required: true, max: 120},
      {name: 'description', label: 'Description', type: 'textarea', required: true, max: 600},
      {name: 'category', label: 'Category', type: 'choice', required: true, options: MILESTONE_CATEGORIES},
      {name: 'evidence', label: 'Evidence', type: 'link', required: true, max: 300, help: 'Where this is shown: a page on this site, like /about/, or an https address.'},
      {name: 'project', label: 'Project', type: 'project', help: 'Optional. The project this is about.'},
      {name: 'visibility', label: 'Visibility', type: 'choice', required: true, options: VISIBILITIES}
    ]
  },
  releases: {
    label: 'Releases',
    singular: 'release',
    intro: 'Each project’s published releases. The timeline lists them; a release needs its published page on the project’s own repository, so nothing is listed before it exists.',
    fields: [
      {name: 'project', label: 'Project', type: 'project', required: true, new: true},
      {name: 'version', label: 'Version', type: 'text', required: true, max: 60},
      {name: 'channel', label: 'Channel', type: 'choice', required: true, options: RELEASE_CHANNELS},
      {name: 'date', label: 'Published', type: 'date', required: true},
      {name: 'url', label: 'Release page', type: 'url', required: true, max: 300, help: 'The release on GitHub: the project’s repository, then /releases/tag/…'},
      {name: 'notes', label: 'Notes', type: 'textarea', max: 600}
    ]
  }
};

export const isKind = (kind) => Object.hasOwn(KINDS, kind);

// ---------------------------------------------------------------------------------- checks

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const PATTERNS = {year: /^\d{4}$/, month: /^\d{4}-(0[1-9]|1[0-2])$/, day: DAY};

/** Whether `value` is a real calendar day, YYYY-MM-DD. */
export function isDay(value) {
  const match = DAY.exec(String(value));
  if (!match) return false;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.toISOString().slice(0, 10) === value;
}

const isHttps = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && url.hostname.includes('.');
  } catch {
    return false;
  }
};
const isSitePath = (value) => /^\/[A-Za-z0-9\-._~/#%]*$/.test(value) && !value.startsWith('//');

const clean = (value) => String(value ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');
const oneLine = (value) => clean(value).replace(/\s+/g, ' ').trim();
const paragraphs = (value) => clean(value).split(/\n\s*\n/).map((part) => part.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n\n');

export const slugify = (value) => String(value).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');

/**
 * Reads one item's fields from a form (`get(name)` returns a string or null) and checks them.
 * Returns {value, errors}: errors by field name, or null. `projects` is the list of project slugs.
 */
export function readRecordForm(kind, get, {isNew = false, projects = [], today = null} = {}) {
  const definition = KINDS[kind];
  const value = {};
  const errors = {};
  for (const field of definition.fields) {
    if (field.new && !isNew) continue;
    const raw = get(field.name);
    let item;
    if (field.type === 'lines') {
      item = clean(raw).split('\n').map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean);
      if (item.length > field.items) errors[field.name] = `Up to ${field.items} lines.`;
      else if (item.some((line) => line.length > field.max)) errors[field.name] = `Each line can be up to ${field.max} characters.`;
      else if (new Set(item.map((line) => line.toLowerCase())).size !== item.length) errors[field.name] = 'A name is listed twice.';
    } else {
      item = field.type === 'textarea' ? paragraphs(raw) : oneLine(raw);
      if (!item) {
        if (field.required) errors[field.name] = `${field.label} is needed.`;
      } else if (field.max && item.length > field.max) {
        errors[field.name] = `Up to ${field.max} characters; this is ${item.length}.`;
      } else if (field.type === 'url' && !isHttps(item)) {
        errors[field.name] = 'An https address, like https://example.com/name.';
      } else if (field.type === 'link' && !isHttps(item) && !isSitePath(item)) {
        errors[field.name] = 'A page on this site, like /about/, or an https address.';
      } else if (field.type === 'date' && !isDay(item)) {
        errors[field.name] = 'A date as YYYY-MM-DD.';
      } else if (field.type === 'date' && today && item > today) {
        errors[field.name] = 'That date hasn’t happened yet.';
      } else if (field.type === 'choice' && !ids(field.options).includes(item)) {
        errors[field.name] = 'Choose one of the options.';
      } else if (field.type === 'project' && !projects.includes(item)) {
        errors[field.name] = 'Choose one of the projects.';
      }
    }
    value[field.name] = item === '' ? null : item;
  }

  if (kind === 'identity') {
    value.aliases ??= [];
  }
  if (kind === 'accounts') {
    if (value.method && !value.verified && !errors.verified) errors.verified = 'Add the day it was verified, or set “How it was verified” to Not recorded.';
    if (value.verified && !value.method && !errors.method) errors.method = 'Say how it was verified.';
    if (value.status === 'unverified' && value.verified) errors.status = 'An account with a verification date isn’t unverified. Choose its status.';
  }
  if (kind === 'milestones' && value.date && value.precision && !errors.date) {
    const pattern = PATTERNS[value.precision];
    if (!pattern?.test(value.date) || (value.precision === 'day' && !isDay(value.date))) {
      errors.date = `For a ${value.precision} precision, write the date as ${value.precision === 'day' ? 'YYYY-MM-DD' : value.precision === 'month' ? 'YYYY-MM' : 'YYYY'}.`;
    } else if (today && value.date > today.slice(0, value.date.length)) {
      errors.date = 'That date hasn’t happened yet.';
    }
  }
  return {value, errors: Object.keys(errors).length ? errors : null};
}

// ---------------------------------------------------------------------------------- the files

/** The items of a kind as a flat list: each with `id` and `title`, and releases with `project`. */
export function itemsOf(kind, data) {
  if (kind === 'identity') return [];
  if (kind === 'accounts') return data.map((item) => ({...item, title: `${item.platform} · ${item.handle}`}));
  if (kind === 'milestones') return data.map((item) => ({...item}));
  return data.flatMap((project) => (project.releases ?? []).map((release) => ({
    ...release,
    project: project.slug,
    projectName: project.name,
    id: releaseId(project.slug, release.version),
    title: `${project.name} ${release.version}`
  })));
}

export const releaseId = (slug, version) => `${slug}@${version}`;

const byDateDesc = (a, b) => String(b.date).localeCompare(String(a.date));

/**
 * Applies one change to a record file's parsed contents: `save` (a new item when `id` is empty),
 * or `delete`. Returns {data, id, title}, or {errors} for a field, or {error} for the whole change.
 */
export function applyRecordChange(kind, data, {action, id = '', value = null}) {
  if (kind === 'identity') {
    if (action !== 'save') return {error: 'The identity record can only be saved.'};
    const next = {...data};
    for (const [key, item] of Object.entries(value)) {
      if (item === null || (Array.isArray(item) && !item.length)) delete next[key];
      else next[key] = item;
    }
    return {data: next, id: 'identity', title: value.canonicalName};
  }

  if (kind === 'releases') {
    const [slug] = id.split('@');
    const projects = data.map((project) => ({...project, releases: [...(project.releases ?? [])]}));
    const owner = id ? projects.find((project) => project.slug === slug) : projects.find((project) => project.slug === value?.project);
    if (!owner) return {error: 'That project isn’t in the records.'};
    const index = id ? owner.releases.findIndex((release) => releaseId(owner.slug, release.version) === id) : -1;
    if (id && index === -1) return {error: 'That release isn’t in the records any more. It may have been changed in another tab.'};
    if (action === 'delete') {
      const [removed] = owner.releases.splice(index, 1);
      return {data: projects, id, title: `${owner.name} ${removed.version}`};
    }
    if (!value.url.startsWith(`${owner.repository}/releases/`)) {
      return {errors: {url: `A release page on the project’s own repository: ${owner.repository}/releases/…`}};
    }
    if (owner.releases.some((release, at) => at !== index && release.version.toLowerCase() === value.version.toLowerCase())) {
      return {errors: {version: `${owner.name} already has a release ${value.version}.`}};
    }
    const release = withoutEmpty({version: value.version, channel: value.channel, date: value.date, url: value.url, notes: value.notes});
    if (index === -1) owner.releases.push(release);
    else owner.releases[index] = release;
    owner.releases.sort(byDateDesc);
    return {data: projects, id: releaseId(owner.slug, release.version), title: `${owner.name} ${release.version}`};
  }

  const list = [...data];
  const index = id ? list.findIndex((item) => item.id === id) : -1;
  if (id && index === -1) return {error: `That ${KINDS[kind].singular} isn’t in the records any more. It may have been changed in another tab.`};
  if (action === 'delete') {
    const [removed] = list.splice(index, 1);
    return {data: list, id, title: titleOf(kind, removed)};
  }
  if (action !== 'save') return {error: 'That action wasn’t recognised.'};
  let itemId = id;
  if (!itemId) {
    const base = slugify(kind === 'accounts' ? `${value.platform} ${value.handle}` : `${value.date} ${value.title}`) || kind;
    itemId = base;
    for (let n = 2; list.some((item) => item.id === itemId); n += 1) itemId = `${base}-${n}`;
  }
  if (kind === 'accounts' && list.some((item, at) => at !== index && item.url === value.url)) {
    return {errors: {url: 'That address is already listed.'}};
  }
  const item = withoutEmpty({id: itemId, ...value});
  if (index === -1) list.push(item);
  else list[index] = item;
  if (kind === 'milestones') list.sort(byDateDesc);
  return {data: list, id: itemId, title: titleOf(kind, item)};
}

const titleOf = (kind, item) => (kind === 'accounts' ? `${item.platform} · ${item.handle}` : item.title);
const withoutEmpty = (object) => Object.fromEntries(Object.entries(object).filter(([, item]) => item !== null && item !== undefined && item !== ''));

/**
 * The file's text, in the style projects.json has always been written: two-space indents, and an
 * array of plain values on one line. Parsing and formatting an unchanged file gives the same text.
 */
export function formatRecords(data) {
  const format = (value, indent) => {
    if (Array.isArray(value)) {
      if (!value.length) return '[]';
      if (value.every((item) => item === null || typeof item !== 'object')) return `[${value.map((item) => JSON.stringify(item)).join(', ')}]`;
      const inner = `${indent}  `;
      return `[\n${value.map((item) => inner + format(item, inner)).join(',\n')}\n${indent}]`;
    }
    if (value && typeof value === 'object') {
      const entries = Object.entries(value);
      if (!entries.length) return '{}';
      const inner = `${indent}  `;
      return `{\n${entries.map(([key, item]) => `${inner}${JSON.stringify(key)}: ${format(item, inner)}`).join(',\n')}\n${indent}}`;
    }
    return JSON.stringify(value);
  };
  return `${format(data, '')}\n`;
}

// projects.json is formatted by hand, differently from project to project, so a release is saved by
// rewriting only that project's "releases" array and leaving every other character as it was.

/** The index just past the JSON value that starts at `start` in `text`. */
function valueEnd(text, start) {
  let depth = 0;
  for (let at = start; at < text.length; at += 1) {
    const char = text[at];
    if (char === '"') {
      for (at += 1; at < text.length && text[at] !== '"'; at += 1) if (text[at] === '\\') at += 1;
    } else if (char === '[' || char === '{') {
      depth += 1;
    } else if (char === ']' || char === '}') {
      depth -= 1;
      if (depth === 0) return at + 1;
    }
  }
  return -1;
}

const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The text of a record file after a change. For the projects file, each project's "releases" array
 * is rewritten in place in `previous`; a project without one gets it as its last key. Anything that
 * can't be placed that way, or any other kind, is written whole by formatRecords.
 */
export function serializeRecords(kind, data, previous = '') {
  if (kind !== 'releases' || !previous) return formatRecords(data);
  let text = previous;
  for (const project of data) {
    const slugAt = text.indexOf(`"slug": ${JSON.stringify(project.slug)}`);
    if (slugAt === -1) return formatRecords(data);
    const objectStart = text.lastIndexOf('{', slugAt);
    const objectEnd = valueEnd(text, objectStart);
    if (objectStart === -1 || objectEnd === -1) return formatRecords(data);
    const block = text.slice(objectStart, objectEnd);
    const releases = formatRecords(project.releases ?? []).trimEnd().replace(/\n/g, '\n    ');
    const key = block.indexOf('"releases": ');
    let next;
    if (key === -1) {
      const close = block.lastIndexOf('\n');
      next = `${block.slice(0, close)},\n    "releases": ${releases}${block.slice(close)}`;
    } else {
      const valueStart = key + '"releases": '.length;
      next = block.slice(0, valueStart) + releases + block.slice(valueEnd(block, valueStart));
    }
    text = text.slice(0, objectStart) + next + text.slice(objectEnd);
  }
  try {
    if (sameJson(JSON.parse(text), data)) return text;
  } catch {
    // Fall through to a whole rewrite.
  }
  return formatRecords(data);
}

/**
 * Every problem with a whole record file, as sentences: what tools/test-records.mjs checks on every
 * build, and what the Worker checks before it commits.
 */
export function recordProblems(kind, data, {projects = []} = {}) {
  const problems = [];
  const asForm = (item) => (name) => {
    const value = item[name];
    if (Array.isArray(value)) return value.join('\n');
    return value === undefined || value === null ? '' : String(value);
  };
  if (kind === 'identity') {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return ['The identity record must be an object.'];
    const {errors} = readRecordForm(kind, asForm(data));
    for (const [field, text] of Object.entries(errors ?? {})) problems.push(`identity ${field}: ${text}`);
    return problems;
  }
  if (!Array.isArray(data)) return [`The ${kind} record must be a list.`];
  if (kind === 'releases') {
    for (const project of data) {
      for (const release of project.releases ?? []) {
        const {errors} = readRecordForm(kind, asForm(release));
        for (const [field, text] of Object.entries(errors ?? {})) problems.push(`${project.slug} ${release.version}: ${field}: ${text}`);
        if (!String(release.url ?? '').startsWith(`${project.repository}/releases/`)) problems.push(`${project.slug} ${release.version}: the release page isn’t on the project’s repository.`);
      }
      const versions = (project.releases ?? []).map((release) => String(release.version).toLowerCase());
      if (new Set(versions).size !== versions.length) problems.push(`${project.slug}: a version is listed twice.`);
    }
    return problems;
  }
  const seen = new Set();
  for (const item of data) {
    if (!item?.id || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.id)) problems.push(`${kind}: an item has no usable id (${JSON.stringify(item?.id)}).`);
    if (seen.has(item?.id)) problems.push(`${kind}: the id ${item.id} is used twice.`);
    seen.add(item?.id);
    const {errors} = readRecordForm(kind, asForm(item), {projects});
    for (const [field, text] of Object.entries(errors ?? {})) problems.push(`${kind} ${item?.id}: ${field}: ${text}`);
  }
  return problems;
}

// ---------------------------------------------------------------------------------- for pages

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** A milestone or release date at its own precision: "2023", "May 2023" or "December 23, 2023". */
export function formatRecordDate(date, precision = 'day') {
  const [year, month, day] = String(date).split('-').map(Number);
  if (precision === 'year' || !month) return String(year);
  if (precision === 'month' || !day) return `${MONTHS[month - 1]} ${year}`;
  return `${MONTHS[month - 1]} ${day}, ${year}`;
}

/**
 * The public timeline: the milestones marked for the site, and every project release, newest
 * first. Each entry has date, precision, title, description, category, evidence and project.
 */
export function timelineEntries(milestones, projects) {
  const names = new Map(projects.map((project) => [project.slug, project.name]));
  const entries = milestones.filter((item) => item.visibility === 'public').map((item) => ({
    id: item.id,
    date: item.date,
    precision: item.precision,
    title: item.title,
    description: item.description,
    category: item.category,
    evidence: item.evidence,
    project: item.project ? names.get(item.project) ?? null : null
  }));
  for (const project of projects) {
    for (const release of project.releases ?? []) {
      entries.push({
        id: `release-${project.slug}-${slugify(release.version)}`,
        date: release.date,
        precision: 'day',
        title: `${project.name} ${release.version}`,
        description: release.notes ?? '',
        category: 'release',
        channel: release.channel,
        evidence: release.url,
        project: project.name
      });
    }
  }
  return entries.sort((a, b) => byDateDesc(a, b) || a.title.localeCompare(b.title));
}
