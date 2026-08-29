#!/usr/bin/env node

import { readFile, writeFile, unlink } from 'node:fs/promises';

const PAGE_FILES = [
  'index.html',
  'about/index.html',
  'work/index.html',
  'community/index.html',
  'schedule/index.html',
  'live/index.html',
  'connect/index.html'
];

const pagePolicy = {
  'index.html': {
    title: 'Sammy The Femboy Puppy | VRChat Creator & Developer',
    description: 'Official creator portfolio for Sammy The Femboy Puppy: VRChat work, streaming, development projects, creator systems, skills, and verified profiles.',
    ogTitle: 'Sammy The Femboy Puppy | VRChat Creator & Developer',
    ogDescription: 'Official portfolio for Sammy The Femboy Puppy, covering VRChat creation, streaming, development, creator systems, and verified profiles.',
    twitterTitle: 'Sammy The Femboy Puppy | VRChat Creator & Developer',
    twitterDescription: 'VRChat creator, streamer, developer, and community builder. Explore Sammy’s projects, skills, creator work, and verified profiles.'
  },
  'about/index.html': {
    title: 'About Sammy The Femboy Puppy | Creator Biography',
    description: 'Biography of Sammy The Femboy Puppy, also known as AKASammyThePuppy: furry creator, VRChat storyteller, streamer, developer, and community builder.',
    ogTitle: 'About Sammy The Femboy Puppy | Creator Biography',
    ogDescription: 'The creator biography, furry journey, VRChat work, development path, and community-building story behind AKASammyThePuppy.',
    twitterTitle: 'About Sammy The Femboy Puppy | Creator Biography',
    twitterDescription: 'Meet AKASammyThePuppy through the creator biography, VRChat journey, development work, and community-building story.'
  },
  'work/index.html': {
    title: "Sammy's Work & Skills | VRChat, Web & Creator Systems",
    description: "Explore Sammy's first-party portfolio: web and technical SEO projects, Unity and VRChat work, creator integrations, streaming systems, automation, and development evidence.",
    ogTitle: "Sammy's Work & Skills | VRChat, Web & Creator Systems",
    ogDescription: "First-party evidence of Sammy's web, technical SEO, Unity, VRChat, automation, streaming, and creator-system work.",
    twitterTitle: "Sammy's Work & Skills | VRChat, Web & Creator Systems",
    twitterDescription: "A first-party portfolio of Sammy's VRChat, web, technical SEO, automation, streaming, and creator-system work."
  },
  'community/index.html': {
    title: "Sammy's Community Work | Mello Zone & VRChat",
    description: 'A creator case study of how Sammy founded and develops Mello Zone across Discord, VRChat, publishing, safety systems, events, and community operations.',
    ogTitle: "Sammy's Community Work | Mello Zone & VRChat",
    ogDescription: 'Community-leadership case study covering the systems, decisions, and lessons behind Sammy’s work building Mello Zone.',
    twitterTitle: "Sammy's Community Work | Mello Zone & VRChat",
    twitterDescription: 'How Sammy approaches community architecture, VRChat events, safety systems, publishing, and Mello Zone leadership.'
  },
  'schedule/index.html': {
    title: "Sammy's Schedule | Streams, VRChat & Creator Events",
    description: "See Sammy The Femboy Puppy's public streaming, VRChat, gaming, and creator-event schedule, with links for live and last-minute updates.",
    ogTitle: "Sammy's Schedule | Streams, VRChat & Creator Events",
    ogDescription: 'Public streams, VRChat appearances, gaming sessions, creator events, and schedule updates for Sammy The Femboy Puppy.',
    twitterTitle: "Sammy's Schedule | Streams, VRChat & Creator Events",
    twitterDescription: 'Public streams, VRChat appearances, gaming sessions, creator events, and schedule updates for Sammy The Femboy Puppy.'
  },
  'live/index.html': {
    title: 'Sammy Live | Twitch & VRChat Streams',
    description: 'Current live status for Sammy The Femboy Puppy, with Twitch, VRChat, gaming, and creator-stream links.',
    ogTitle: 'Sammy Live | Twitch & VRChat Streams',
    ogDescription: 'Current creator-stream status and official live links for Sammy The Femboy Puppy.',
    twitterTitle: 'Sammy Live | Twitch & VRChat Streams',
    twitterDescription: 'Current creator-stream status and official live links for Sammy The Femboy Puppy.'
  },
  'connect/index.html': {
    title: 'Official Sammy Links | Streaming, Social, Gaming & VRChat',
    description: 'Canonical directory of official Sammy The Femboy Puppy profiles across Twitch, YouTube, TikTok, VRChat, gaming, development, social platforms, and contact paths.',
    ogTitle: 'Official Sammy Links | Verified Creator Profiles',
    ogDescription: "Verify Sammy The Femboy Puppy's official creator, streaming, social, gaming, development, VRChat, and contact profiles.",
    twitterTitle: 'Official Sammy Links | Verified Creator Profiles',
    twitterDescription: "Verify Sammy The Femboy Puppy's official creator, streaming, social, gaming, development, VRChat, and contact profiles."
  }
};

function escapeAttr(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;');
}

function attr(tag, name) {
  return tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i'))?.slice(1).find(v => v !== undefined) ?? '';
}

function setAttr(tag, name, value) {
  const encoded = escapeAttr(value);
  const re = new RegExp(`(\\b${name}\\s*=\\s*)(["'])([\\s\\S]*?)\\2`, 'i');
  if (re.test(tag)) return tag.replace(re, `$1"${encoded}"`);
  return tag.replace(/\s*\/?>$/, match => ` ${name}="${encoded}"${match.endsWith('/>') ? '/>' : '>'}`);
}

function setMeta(html, selectorName, selectorValue, content) {
  let found = false;
  const output = html.replace(/<meta\b[^>]*>/gi, tag => {
    if (attr(tag, selectorName).toLowerCase() !== selectorValue.toLowerCase()) return tag;
    found = true;
    return setAttr(tag, 'content', content);
  });
  if (!found) throw new Error(`Missing meta ${selectorName}=${selectorValue}`);
  return output;
}

function setTitle(html, value) {
  if (!/<title>[\s\S]*?<\/title>/i.test(html)) throw new Error('Missing <title>');
  return html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeAttr(value)}</title>`);
}

function replaceRequired(text, before, after, label) {
  if (!text.includes(before)) throw new Error(`Missing replacement anchor: ${label}`);
  return text.replace(before, after);
}

function updateJsonLd(html, file) {
  return html.replace(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi, (whole, raw) => {
    let data;
    try { data = JSON.parse(raw); } catch { return whole; }
    const nodes = Array.isArray(data?.['@graph']) ? data['@graph'] : [data];
    for (const node of nodes) {
      if (!node || typeof node !== 'object') continue;
      const type = node['@type'];
      if (type === 'Person' && node['@id'] === 'https://akasammythepuppy.mellozone.site/#sammy') {
        node.description = 'Furry creator, VRChat storyteller, streamer, developer, community builder, and founder of Mello Zone.';
        node.jobTitle = 'Creator and Developer';
      }
      if (file === 'index.html' && type === 'ProfilePage') {
        node.name = pagePolicy[file].title;
        node.headline = 'Sammy The Femboy Puppy';
      }
      if (file === 'about/index.html' && type === 'ProfilePage') {
        node.name = pagePolicy[file].title;
        node.description = pagePolicy[file].description;
      }
      if (file === 'work/index.html' && type === 'CollectionPage') {
        node.name = pagePolicy[file].title;
        node.description = pagePolicy[file].description;
      }
      if (file === 'community/index.html' && type === 'WebPage') {
        node.name = pagePolicy[file].title;
        node.description = pagePolicy[file].description;
      }
      if (file === 'schedule/index.html' && type === 'WebPage') {
        node.name = pagePolicy[file].title;
        node.description = pagePolicy[file].description;
      }
      if (file === 'live/index.html' && type === 'WebPage') {
        node.name = pagePolicy[file].title;
        node.description = pagePolicy[file].description;
      }
      if (file === 'connect/index.html' && type === 'ProfilePage') {
        node.name = pagePolicy[file].ogTitle;
        node.description = 'Canonical public identity and profile directory for Sammy The Femboy Puppy.';
      }
      if (file === 'index.html' && type === 'FAQPage' && Array.isArray(node.mainEntity)) {
        const creatorQuestion = node.mainEntity.find(item => item?.['@type'] === 'Question' && item.name === 'What is Mello Zone?');
        if (creatorQuestion) {
          creatorQuestion.name = 'What does Sammy create?';
          creatorQuestion.acceptedAnswer = {
            '@type': 'Answer',
            text: 'Sammy creates VRChat and furry content, streams, web and technical SEO projects, creator integrations, automation, and community systems. Mello Zone is one community project in that broader portfolio.'
          };
        }
      }
    }
    return whole.replace(raw, `${JSON.stringify(data, null, 2)}\n`);
  });
}

function applyMetadata(html, file) {
  const policy = pagePolicy[file];
  let out = setTitle(html, policy.title);
  out = setMeta(out, 'name', 'description', policy.description);
  out = setMeta(out, 'property', 'og:title', policy.ogTitle);
  out = setMeta(out, 'property', 'og:description', policy.ogDescription);
  out = setMeta(out, 'name', 'twitter:title', policy.twitterTitle);
  out = setMeta(out, 'name', 'twitter:description', policy.twitterDescription);
  return updateJsonLd(out, file);
}

function transformHomepage(html) {
  let out = html;
  out = replaceRequired(out,
    '<p class="hero-lead">Community visionary, Mello Mission ambassador, mental health advocate, developer, furry creator, and sometimes just puppy-minded at the most inconvenient possible moment.</p>',
    '<p class="hero-lead">VRChat creator, streamer, developer, community builder, and serial problem-solver turning online experiments into videos, tools, and projects.</p>',
    'homepage creator lead');
  out = replaceRequired(out, '<li><a href="#community">Community</a></li>', '<li><a href="#community">Community Work</a></li>', 'homepage nav community label');
  out = replaceRequired(out, '<h2 id="community-title">Mello Zone Furry Community</h2>', '<h2 id="community-title">Community Leadership &amp; Mello Zone</h2>', 'homepage community heading');
  out = replaceRequired(out,
    '<p><strong>Mello Zone Furry Community</strong> is an 18+ SFW community built around Discord, VRChat, gaming, creators, events, friendship, and a calmer way to meet people online.</p>',
    '<p><strong>Mello Zone</strong> is one of my largest community projects. This portfolio focuses on the work behind it: community architecture, cross-platform operations, VRChat events, publishing systems, safety paths, and the decisions involved in keeping an online space useful.</p>',
    'homepage community intro');
  out = replaceRequired(out,
    '<p>The community grew out of several earlier experiments and the lessons that came with them. I care less about making a member counter look impressive than about whether people can recognize names, return after being away, share work without being mocked, and understand the boundaries of the space before something goes wrong.</p>',
    '<p>The canonical community information belongs on <a href="https://mellozone.site/">mellozone.site</a>. Here, Mello Zone appears as evidence of my community-building work rather than a second community homepage competing for the same search intent.</p>',
    'homepage community ownership');
  out = replaceRequired(out,
    '<p>It is designed as more than one server: Discord carries everyday conversation, VRChat gives people a place to actually gather, and the public Mello Zone site keeps resources, standards, events, and editorial work available outside a disappearing chat history.</p>',
    '<p>My role spans the systems behind the community: Discord carries everyday conversation, VRChat supports shared experiences, and the public Mello Zone property owns standards, events, safety resources, joining information, and editorial coverage.</p>',
    'homepage community role');
  out = replaceRequired(out,
    '<p>That multi-platform structure also means nobody has to participate everywhere. Someone can mostly use VRChat, another person can prefer Discord, and somebody else can simply read the public Mello Zone guides. The goal is to create several doors into the same community rather than turning one app into a requirement for belonging.</p>',
    '<p>The deeper Community Work page documents the design choices, operational lessons, and platform roles behind that project without duplicating the community property itself.</p>',
    'homepage community close');
  out = replaceRequired(out, '<a class="scene-button" href="https://discord.mellozone.site/"><span>Join Mello Zone</span>', '<a class="scene-button" href="/community/"><span>See my community work</span>', 'homepage community CTA');
  out = replaceRequired(out, '<div class="inline-routes"><a href="https://mellozone.site/">Community site</a><a href="/community/">Why I built it</a></div>', '<div class="inline-routes"><a href="https://mellozone.site/">Mello Zone community site</a><a href="https://mellozone.site/join">Community joining guide</a></div>', 'homepage community links');
  out = replaceRequired(out, '<h2 id="links-title">Official Creator &amp; Community Links</h2>', '<h2 id="links-title">Official Creator Links</h2>', 'homepage links heading');
  out = replaceRequired(out,
    '<p>Pick the platform you actually use and meet me there. This page is the short version; the Connect directory keeps the full list of verified creator, gaming, development, VRChat, and community profiles in one canonical place.</p>',
    '<p>Pick the platform you actually use and meet me there. This page is the short version; the Connect directory is the canonical identity hub for my verified creator, gaming, development, VRChat, social, and contact profiles.</p>',
    'homepage links intro');
  return out;
}

function transformCommunity(html) {
  let out = html;
  const replacements = [
    ['<p class="eyebrow">Belong • find yourself • come home</p>', '<p class="eyebrow">Community leadership portfolio</p>', 'community hero eyebrow'],
    ['<h1>Community is something you build together.</h1>', '<h1>How I build communities across platforms.</h1>', 'community H1'],
    ['<p>Mello Zone is my largest community project: an attempt to connect people across Discord, VRChat, Telegram, the web, events and creator spaces without asking everyone to belong in exactly the same way.</p>', '<p>This page documents my community-building work through Mello Zone: the platform architecture, VRChat activity, safety systems, publishing choices, and operational lessons behind the project. The canonical community information itself lives on mellozone.site.</p>', 'community hero intro'],
    ['<div aria-label="Mello Zone community attributes" class="community-hero-signals"><span>18+ community</span><span>SFW shared spaces</span><span>Discord + VRChat + Telegram + Web</span></div>', '<div aria-label="Sammy community-work attributes" class="community-hero-signals"><span>Founder-led case study</span><span>Community operations</span><span>Discord + VRChat + Publishing</span></div>', 'community hero signals'],
    ['<p class="eyebrow">Why Mello Zone exists</p>', '<p class="eyebrow">Community work</p>', 'community opening eyebrow'],
    ['<h2 id="community-home-heading">Building somewhere people can actually return to</h2>', '<h2 id="community-home-heading">Mello Zone is a project I build, not the subject of this site</h2>', 'community opening heading'],
    ['<p>Mello Zone started with a simple frustration: I did not want to build another server that collected members and slowly became a list of inactive channels. I wanted somewhere people could meet, create, play, talk, disappear for a while, come back, and still feel like they had a place there.</p>', '<p>I founded Mello Zone after seeing how quickly an online community can become a member counter instead of a place people actually return to. Building it became a practical project in moderation design, platform roles, onboarding, creator support, events, public documentation, and community memory.</p>', 'community opening paragraph one'],
    ['<p>That meant thinking beyond a single platform. Today the community connects public web resources, Discord, Telegram, VRChat, events, gaming spaces, creator projects and the conversations that happen between them.</p>', '<p>This creator property records what I built and what I learned. The community property at mellozone.site owns the public standards, joining information, events, safety guidance, resources, and editorial coverage so the two sites do not compete for the same search topic.</p>', 'community opening paragraph two'],
    ['<div class="button-row community-intro-actions"><a class="button primary" href="https://mellozone.site/">Explore Mello Zone</a><a class="button" href="https://mellozone.site/join">How to Join</a></div>', '<div class="button-row community-intro-actions"><a class="button primary" href="https://mellozone.site/">View the Mello Zone community site</a><a class="button" href="https://mellozone.site/join">Read the joining guide</a></div>', 'community opening actions'],
    ['<blockquote class="community-opening-quote"><span>The goal is not to make every member participate everywhere.</span><strong>It is to give people more than one door into the same community.</strong></blockquote>', '<blockquote class="community-opening-quote"><span>The community property explains what Mello Zone is.</span><strong>This portfolio explains what I built and why.</strong></blockquote>', 'community opening quote'],
    ['<div class="section-heading community-presence-heading"><p class="eyebrow">Our presence</p><h2 id="community-doors-heading">One community. Several doors.</h2><p>Each platform has a different job. Instead of duplicating the same channels everywhere, I want each space to do what it is actually good at.</p></div>', '<div class="section-heading community-presence-heading"><p class="eyebrow">Platform architecture</p><h2 id="community-doors-heading">What I designed each platform to do</h2><p>I use each platform for a different operational job rather than duplicating the same community everywhere. This is part of the architecture behind the project, not a replacement for the canonical Mello Zone platform directory.</p></div>', 'community platform heading'],
    ['<p class="eyebrow">Standards and safety</p>', '<p class="eyebrow">Community operations</p>', 'community standards eyebrow'],
    ['<h2 id="community-boundaries-heading">Welcoming does not mean boundaryless</h2>', '<h2 id="community-boundaries-heading">The policies live on Mello Zone; my role is building the system behind them</h2>', 'community standards heading'],
    ['<p>Mello Zone is an <strong>18+ community with safe-for-work shared spaces</strong>. Inclusion cannot mean ignoring behavior that harms other people. Community requires clear expectations, consent, privacy, creator ownership, moderation, accountability and ways to ask for help without turning every conflict into public entertainment.</p>', '<p>The canonical standards and safety information live on <strong>mellozone.site</strong>. On this portfolio, those public routes serve as evidence of the systems I help build around expectations, consent, privacy, creator ownership, moderation, accountability, and private reporting.</p>', 'community standards paragraph one'],
    ['<p>I do not think any moderation system will ever be perfect. I do believe people deserve to know what the standards are, where they can privately report a concern, and what review paths exist when something goes wrong.</p>', '<p>The design lesson is simple: community leadership is not only events and friendly copy. It also means making boundaries discoverable before a conflict and giving people a clear route when something goes wrong.</p>', 'community standards paragraph two'],
    ['<div class="community-future-copy"><p class="eyebrow">Still being built</p><h2 id="community-next-heading">What we are building toward</h2>', '<div class="community-future-copy"><p class="eyebrow">Next community systems</p><h2 id="community-next-heading">What I am building toward</h2>', 'community future heading'],
    ['<div><p class="eyebrow">Find your way in</p><h2 id="community-way-in-heading">There is no required way to belong here.</h2><p>Pick the doorway that fits how you want to participate. You do not have to be everywhere to be part of the same community.</p></div>', '<div><p class="eyebrow">See the community itself</p><h2 id="community-way-in-heading">The community property is the place to participate.</h2><p>If you are looking to join rather than study my community-building work, use the official Mello Zone destinations below.</p></div>', 'community final intro']
  ];
  for (const [before, after, label] of replacements) out = replaceRequired(out, before, after, label);
  const blogSection = /<section aria-labelledby="community-blog-heading"[\s\S]*?<\/section>/;
  if (!blogSection.test(out)) throw new Error('Missing community blog section');
  out = out.replace(blogSection, `<section aria-labelledby="community-evidence-heading" class="page-section wide-section community-blog-editorial reveal">\n<div class="community-blog-heading"><div><p class="eyebrow">Published evidence</p><h2 id="community-evidence-heading">Community publishing belongs on the community property.</h2><p>I build and contribute to public guides, standards, event coverage, and safety material through Mello Zone. Keeping that editorial library on mellozone.site gives the community one canonical publishing home while this page stays focused on my role, decisions, and community-building work.</p></div><div class="button-row"><a class="button" href="https://mellozone.site/blog">See Mello Zone editorial work</a><a class="button" href="/work/">See my development portfolio</a></div></div>\n</section>`);
  return out;
}

async function updatePages() {
  for (const file of PAGE_FILES) {
    let html = await readFile(file, 'utf8');
    html = applyMetadata(html, file);
    if (file === 'index.html') html = transformHomepage(html);
    if (file === 'community/index.html') html = transformCommunity(html);
    await writeFile(file, html, 'utf8');
  }
}

async function updateSitemap() {
  let xml = await readFile('sitemap.xml', 'utf8');
  for (const path of ['/', '/about/', '/work/', '/community/', '/schedule/', '/connect/', '/live/']) {
    const loc = `https://akasammythepuppy.mellozone.site${path}`;
    const escaped = loc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(<loc>${escaped}<\\/loc>\\s*<lastmod>)[^<]+(<\\/lastmod>)`);
    if (!re.test(xml)) throw new Error(`Missing sitemap lastmod for ${loc}`);
    xml = xml.replace(re, `$12026-08-29$2`);
  }
  await writeFile('sitemap.xml', xml, 'utf8');
}

async function updateIndexNow() {
  let script = await readFile('tools/submit-indexnow.mjs', 'utf8');
  script = replaceRequired(script,
    "const urls=new Set();\nfor(const file of changedFiles()){",
    "const urls=new Set();\nconst allCanonicalUrls=[...map.values()].map(path=>BASE+path);\nconst forceBaseline=process.env.INDEXNOW_FORCE_BASELINE==='1';\nif(forceBaseline) for(const url of allCanonicalUrls) urls.add(url);\nfor(const file of changedFiles()){",
    'IndexNow force baseline setup');
  script = replaceRequired(script,
    "  if(file==='assets/data/live-status.json'||file==='video-sitemap.xml'){\n    urls.add(BASE+'/live/');\n  }\n}",
    "  if(file==='assets/data/live-status.json'||file==='video-sitemap.xml'){\n    urls.add(BASE+'/live/');\n  }\n  if(file==='sitemap.xml'||file==='robots.txt'||file==='tools/live-search-audit.mjs'||file==='tools/audit-search-discovery.py'){\n    for(const url of allCanonicalUrls) urls.add(url);\n  }\n}",
    'IndexNow discovery-contract expansion');
  script = replaceRequired(script,
    "if(!urls.size){\n  console.log('[indexnow] no canonical URLs changed');",
    "if(!urls.size){\n  console.log('[indexnow] no canonical URLs changed');",
    'IndexNow no-op anchor');
  await writeFile('tools/submit-indexnow.mjs', script, 'utf8');

  let workflow = await readFile('.github/workflows/indexnow.yml', 'utf8');
  workflow = replaceRequired(workflow,
    '          GITHUB_EVENT_AFTER: ${{ github.sha }}\n        run: node tools/submit-indexnow.mjs',
    "          GITHUB_EVENT_AFTER: ${{ github.sha }}\n          INDEXNOW_FORCE_BASELINE: ${{ github.event_name == 'workflow_dispatch' && '1' || '0' }}\n        run: node tools/submit-indexnow.mjs",
    'IndexNow workflow force baseline');
  await writeFile('.github/workflows/indexnow.yml', workflow, 'utf8');
}

async function updateLiveSearchAudit() {
  let script = await readFile('tools/live-search-audit.mjs', 'utf8');
  const old = `const groups = parseRobotsGroups(robots.body);\nconst googleGroups = groups.filter((group) => group.agents.includes("googlebot"));\nconst applicableGroups = googleGroups.length\n  ? googleGroups\n  : groups.filter((group) => group.agents.includes("*"));\nif (applicableGroups.some(groupBlocksRoot)) {\n  fail("live robots.txt blocks Googlebot from the site root");\n}`;
  const replacement = `const groups = parseRobotsGroups(robots.body);\nfunction assertCrawlerRootAllowed(agent) {\n  const exactGroups = groups.filter((group) => group.agents.includes(agent));\n  const applicableGroups = exactGroups.length\n    ? exactGroups\n    : groups.filter((group) => group.agents.includes("*"));\n  if (applicableGroups.some(groupBlocksRoot)) {\n    fail(\`live robots.txt blocks \${agent} from the site root\`);\n  }\n}\nassertCrawlerRootAllowed("googlebot");\nassertCrawlerRootAllowed("bingbot");`;
  script = replaceRequired(script, old, replacement, 'Google/Bing robots audit');
  script = replaceRequired(script,
    '[search-discovery] PASS: Cloudflare-managed robots permits Google search crawling, ${expectedUrls.length} canonical URLs are present in the live sitemap and source HTML, and IndexNow ownership is valid.',
    '[search-discovery] PASS: Cloudflare-managed robots permits Googlebot and Bingbot search crawling, ${expectedUrls.length} canonical URLs are present in the live sitemap and source HTML, and IndexNow ownership is valid.',
    'live audit success text');
  await writeFile('tools/live-search-audit.mjs', script, 'utf8');
}

async function updateRepositoryAudit() {
  let audit = await readFile('tools/audit-search-discovery.py', 'utf8');
  const insertAfter = 'EXPECTED = {BASE + path for path in PATHS}\n';
  const policy = `EXPECTED_TITLES = {\n    "index.html": "Sammy The Femboy Puppy | VRChat Creator & Developer",\n    "about/index.html": "About Sammy The Femboy Puppy | Creator Biography",\n    "work/index.html": "Sammy's Work & Skills | VRChat, Web & Creator Systems",\n    "community/index.html": "Sammy's Community Work | Mello Zone & VRChat",\n    "schedule/index.html": "Sammy's Schedule | Streams, VRChat & Creator Events",\n    "live/index.html": "Sammy Live | Twitch & VRChat Streams",\n    "connect/index.html": "Official Sammy Links | Streaming, Social, Gaming & VRChat",\n}\n`;
  audit = replaceRequired(audit, insertAfter, insertAfter + policy, 'static title policy');
  const pageLoop = `for path in ["index.html", "about/index.html", "work/index.html", "community/index.html", "schedule/index.html", "live/index.html", "connect/index.html"]:\n    html = (ROOT / path).read_text(encoding="utf-8")\n    if 'name="robots"' not in html or "index, follow" not in html:\n        errors.append(f"{path} does not explicitly remain index/follow")\n`;
  const pageLoopNew = `${pageLoop}    title_match = re.search(r"<title>(.*?)</title>", html, re.I | re.S)\n    title = re.sub(r"\\s+", " ", title_match.group(1)).replace("&amp;", "&").strip() if title_match else ""\n    if title != EXPECTED_TITLES[path]:\n        errors.append(f"{path} search title drifted: {title!r}")\n    if len(title) > 65:\n        errors.append(f"{path} search title exceeds 65 characters")\n    if len(re.findall(r"<h1\\b", html, re.I)) != 1:\n        errors.append(f"{path} must expose exactly one H1")\n\nindex_html = (ROOT / "index.html").read_text(encoding="utf-8")\ncommunity_html = (ROOT / "community/index.html").read_text(encoding="utf-8")\nif "Mello Zone" in EXPECTED_TITLES["index.html"]:\n    errors.append("creator homepage title must not target the Mello Zone community query")\nif "Mello Zone Community |" in community_html:\n    errors.append("creator community-work page regressed into a duplicate Mello Zone community landing page")\nfor marker in ["Community leadership portfolio", "The community property explains what Mello Zone is.", "Community publishing belongs on the community property."]:\n    if marker not in community_html:\n        errors.append(f"creator community-work separation marker missing: {marker}")\n`;
  audit = replaceRequired(audit, pageLoop, pageLoopNew, 'page semantic audit');
  audit = replaceRequired(audit,
    'if "search-console-watch.mjs" in workflow:\n    errors.append("creator workflow still treats its unconfigured Search Console secret as authoritative")\n',
    'if "search-console-watch.mjs" in workflow:\n    errors.append("creator workflow still treats its unconfigured Search Console secret as authoritative")\n\nlive_audit = (ROOT / "tools/live-search-audit.mjs").read_text(encoding="utf-8")\nif \'assertCrawlerRootAllowed("bingbot")\' not in live_audit:\n    errors.append("live search audit does not verify Bingbot root crawl permission")\nindexnow = (ROOT / "tools/submit-indexnow.mjs").read_text(encoding="utf-8")\nif "INDEXNOW_FORCE_BASELINE" not in indexnow:\n    errors.append("IndexNow submitter cannot force a complete canonical baseline")\nindexnow_workflow = (ROOT / ".github/workflows/indexnow.yml").read_text(encoding="utf-8")\nif "INDEXNOW_FORCE_BASELINE" not in indexnow_workflow:\n    errors.append("IndexNow workflow does not expose the force-baseline path")\n',
    'search automation audit expansion');
  await writeFile('tools/audit-search-discovery.py', audit, 'utf8');
}

async function updateMarkdownMirrors() {
  const updates = new Map([
    ['index.md', [
      ['# Sammy The Femboy Puppy', '# Sammy The Femboy Puppy'],
      ['Mello Zone Furry Community', 'Community Leadership & Mello Zone']
    ]],
    ['community.md', [
      ['# Mello Zone Community', "# Sammy's Community Work"],
      ['Mello Zone is my largest community project', 'Mello Zone is one of my largest community projects']
    ]]
  ]);
  for (const [file, replacements] of updates) {
    let text = await readFile(file, 'utf8');
    for (const [before, after] of replacements) {
      if (text.includes(before)) text = text.replace(before, after);
    }
    await writeFile(file, text, 'utf8');
  }
}

await updatePages();
await updateSitemap();
await updateIndexNow();
await updateLiveSearchAudit();
await updateRepositoryAudit();
await updateMarkdownMirrors();

// Remove the one-shot write path after it has produced the checked-in source changes.
await unlink('.github/workflows/apply-search-entity-separation.yml');
await unlink('tools/apply-search-entity-separation.mjs');

console.log('Applied creator entity/search-intent separation across 7 canonical pages, refreshed sitemap dates, and strengthened Bing/IndexNow discovery contracts.');
