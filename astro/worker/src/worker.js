const SITE_ORIGIN = "https://akasammythepuppy.me";
const ALLOWED_EVENTS = new Set(["PageView", "ViewContent", "Contact", "Lead", "Subscribe", "Search", "LeadSubmitted"]);
const SAFE_CUSTOM_DATA = new Set(["content_name", "content_category", "content_type", "search_string", "status", "method", "page_title"]);
const CRAWLER_RE = /(bot|crawler|spider|slurp|facebookexternalhit|chatgpt-user|claude-user|perplexity-user|amzn-user|gemini-deep-research|google-inspectiontool|chrome-lighthouse)/i;
const MAX_EVENT_BODY_BYTES = 12000;
const PAGE_CACHE_CONTROL = "public, no-cache, max-age=0, must-revalidate";
const PRIVATE_REVALIDATE = "private, no-cache, max-age=0, must-revalidate";

// ─────────────────────────────────────────────────────────────────────────────
// Custom robots.txt — served at the edge, authoritative for all crawlers.
// Do NOT add a robots.txt file to astro/public/ — this Worker handles it.
// ─────────────────────────────────────────────────────────────────────────────
const ROBOTS_TXT = `# Sammy The Femboy Puppy - AKASammyThePuppy - Creator Page robots.txt
# Canonical host: https://akasammythepuppy.me
# ------------------------------------------------------------------------------------------------------------------
# Policy:
# - Allow ordinary search indexing, image/video/news discovery, social previews,
#   SEO auditing, ad validation, and user-directed AI search/retrieval.
# - Reserve the site's content from dedicated model-training and bulk-dataset
#   crawlers where those operators provide distinct user-agent controls.
# ------------------------------------------------------------------------------------------------------------------
# URLs that should not appear in search must remain crawlable and use a page-level
# meta robots noindex or X-Robots-Tag: noindex response header.
# ------------------------------------------------------------------------------------------------------------------
# Conditional statement about what each signal means and defines under policy what is or isnt crawler interpretable.
# ------------------------------------------------------------------------------------------------------------------

# As a condition of accessing this website, you agree to abide by the following
# content signals:

# (a)  If a Content-Signal = yes, you may collect content for the corresponding
#      use.
# (b)  If a Content-Signal = no, you may not collect content for the
#      corresponding use.
# (c)  If the website operator does not include a Content-Signal for a
#      corresponding use, the website operator neither grants nor restricts
#      permission via Content-Signal with respect to the corresponding use.

# The content signals and their meanings are:

# search:   building a search index and providing search results (e.g., returning
#           hyperlinks and short excerpts from your website's contents). Search does not
#           include providing AI-generated search summaries.
# ai-input: inputting content into one or more AI models (e.g., retrieval
#           augmented generation, grounding, or other real-time taking of content for
#           generative AI search answers).
# ai-train: training or fine-tuning AI models.
# use:      how AI systems may consume the content (immediate, reference, or full).
#
# ai-input is intentionally omitted from the active Content-Signal. The site
# neither grants nor restricts that use through Content-Signal; access for named
# AI-search and user-directed retrieval agents is handled by Allow rules below.

# ANY RESTRICTIONS EXPRESSED VIA CONTENT SIGNALS ARE EXPRESS RESERVATIONS OF
# RIGHTS UNDER ARTICLE 4 OF THE EUROPEAN UNION DIRECTIVE 2019/790 ON COPYRIGHT
# AND RELATED RIGHTS IN THE DIGITAL SINGLE MARKET.

# ---------------------------------------------------------------------------
# PRIORITY SEARCH, REGIONAL SEARCH, AND AI-ANSWER DISCOVERY
# These named groups repeat the Content-Signal because a specific user-agent
# group does not inherit directives from the wildcard group.
# ---------------------------------------------------------------------------
# BEGIN SAMMY MANAGED CONTENT [MODIFIED CONTENT FOR OPTIMIZATION]
User-agent: Googlebot
User-agent: Googlebot-Image
User-agent: Googlebot-Video
User-agent: Googlebot-News
User-agent: Bingbot
User-agent: DuckDuckBot
User-agent: Applebot
User-agent: Slurp
User-agent: YandexBot
User-agent: Baiduspider
User-agent: PetalBot
User-agent: Yeti
User-agent: MojeekBot
User-agent: SeznamBot
User-agent: Teoma
User-agent: Amzn-SearchBot
User-agent: Amzn-User
User-agent: OAI-SearchBot
User-agent: ChatGPT-User
User-agent: Claude-SearchBot
User-agent: Claude-User
User-agent: PerplexityBot
User-agent: Perplexity-User
User-agent: DuckAssistBot
User-agent: Gemini-Deep-Research
Content-Signal: search=yes,ai-train=no,use=reference
Allow: /

# Brave Search does not expose a distinct robots.txt product token. Keeping
# Googlebot crawlable keeps the site eligible for Brave's crawler policy.

# ---------------------------------------------------------------------------
# SOCIAL AND MESSAGING LINK PREVIEWS
# ---------------------------------------------------------------------------
User-agent: facebookexternalhit
User-agent: FacebookBot
User-agent: Facebot
User-agent: meta-externalfetcher
User-agent: meta-webindexer
User-agent: meta-externalads
User-agent: Twitterbot
User-agent: LinkedInBot
User-agent: Discordbot
User-agent: Pinterestbot
User-agent: Slackbot
User-agent: TelegramBot
User-agent: WhatsApp
User-agent: ViberBot
Content-Signal: search=yes,ai-train=no,use=reference
Allow: /

# ---------------------------------------------------------------------------
# SEO AUDITS, SEARCH TESTING, SHOPPING, AND AD VALIDATION
# AdsBot-Google and Mediapartners-Google receive explicit groups because some
# Google special-case crawlers do not use the global wildcard group.
# ---------------------------------------------------------------------------
User-agent: Google-InspectionTool
User-agent: Storebot-Google
User-agent: AdsBot-Google
User-agent: Mediapartners-Google
User-agent: OAI-AdsBot
User-agent: AhrefsBot
User-agent: AhrefsSiteAudit
User-agent: SemrushBot
User-agent: SiteAuditBot
User-agent: Rogerbot
User-agent: MJ12bot
User-agent: DotBot
User-agent: DataForSeoBot
User-agent: Chrome-Lighthouse
Content-Signal: search=yes,ai-train=no,use=reference
Allow: /

# ---------------------------------------------------------------------------
# DEFAULT PUBLIC-WEB ACCESS
# This also permits legitimate crawlers not yet named above.
# ---------------------------------------------------------------------------
User-agent: *
Content-Signal: search=yes,ai-train=no,use=reference
Allow: /

# ---------------------------------------------------------------------------
# DEDICATED MODEL-TRAINING, EXTENDED-USE, AND BULK-DATASET CRAWLERS
# Search-specific and user-directed counterparts remain allowed above.
# ---------------------------------------------------------------------------
User-agent: Applebot-Extended
User-agent: Google-Extended
User-agent: GPTBot
User-agent: ClaudeBot
User-agent: anthropic-ai
User-agent: Claude-Web
User-agent: Amazonbot
User-agent: meta-externalagent
User-agent: Bytespider
User-agent: CCBot
User-agent: cohere-training-data-crawler
User-agent: AI2Bot
User-agent: Ai2Bot-Dolma
User-agent: AI2Bot-DeepResearchEval
User-agent: DigitalOceanGenAICrawler
User-agent: img2dataset
User-agent: laion-huggingface-processor
Disallow: /

# Sitemap Location:
Sitemap: https://akasammythepuppy.me/sitemap.xml

# ---------------------------------------------------------------------------
# END SAMMY MANAGED CONTENT [MODIFIED CONTENT FOR OPTIMIZATION]
`;

// ─────────────────────────────────────────────────────────────────────────────
// Helper functions (unchanged from original)
// ─────────────────────────────────────────────────────────────────────────────
function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": PRIVATE_REVALIDATE
    }
  });
}

function parseCookies(header = "") {
  return Object.fromEntries(
    header.split(";").map((v) => v.trim()).filter(Boolean).map((v) => {
      const i = v.indexOf("=");
      if (i < 0) return [v, ""];
      try {
        return [v.slice(0, i), decodeURIComponent(v.slice(i + 1))];
      } catch {
        return [v.slice(0, i), v.slice(i + 1)];
      }
    })
  );
}

function safeCustomData(input) {
  const out = {};
  if (!input || typeof input !== "object" || Array.isArray(input)) return out;
  for (const [key, value] of Object.entries(input)) {
    if (!SAFE_CUSTOM_DATA.has(key)) continue;
    if (typeof value === "string") out[key] = value.slice(0, 300);
    else if (typeof value === "number" || typeof value === "boolean") out[key] = value;
  }
  return out;
}

function makeFbc(sourceUrl, eventTime) {
  const fbclid = sourceUrl.searchParams.get("fbclid");
  if (!fbclid) return null;
  return `fb.1.${eventTime * 1e3}.${fbclid.slice(0, 500)}`;
}

async function readBodyWithinLimit(request) {
  const contentLength = request.headers.get("content-length");
  if (contentLength && Number(contentLength) > MAX_EVENT_BODY_BYTES) {
    return { tooLarge: true };
  }
  if (!request.body) return { raw: "" };
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let raw = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_EVENT_BODY_BYTES) {
        await reader.cancel();
        return { tooLarge: true };
      }
      raw += decoder.decode(value, { stream: true });
    }
    raw += decoder.decode();
    return { raw };
  } catch {
    try {
      await reader.cancel();
    } catch {
    }
    return { invalid: true };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Meta Conversions API handler (unchanged from original)
// ─────────────────────────────────────────────────────────────────────────────
async function handleMetaCapi(request, env) {
  if (request.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405);
  const origin = request.headers.get("origin");
  if (origin !== SITE_ORIGIN) return jsonResponse({ error: "origin_not_allowed" }, 403);
  const contentType = request.headers.get("content-type") || "";
  if (!contentType.toLowerCase().startsWith("application/json")) {
    return jsonResponse({ error: "content_type_not_allowed" }, 415);
  }
  if (request.headers.get("sec-gpc") === "1" || request.headers.get("dnt") === "1") {
    return new Response(null, { status: 204, headers: { "cache-control": PRIVATE_REVALIDATE } });
  }
  const bodyRead = await readBodyWithinLimit(request);
  if (bodyRead.tooLarge) {
    return jsonResponse({ error: "payload_too_large" }, 413);
  }
  if (bodyRead.invalid) return jsonResponse({ error: "invalid_body" }, 400);
  const raw = bodyRead.raw;
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return jsonResponse({ error: "invalid_json" }, 400);
  }
  const eventName = String(body.event_name || "");
  if (!ALLOWED_EVENTS.has(eventName)) return jsonResponse({ error: "unsupported_event" }, 400);
  const eventId = String(body.event_id || "").slice(0, 100);
  if (!/^[A-Za-z0-9._:-]{8,100}$/.test(eventId)) {
    return jsonResponse({ error: "invalid_event_id" }, 400);
  }
  const now = Math.floor(Date.now() / 1e3);
  const eventTime = Number(body.event_time || now);
  if (!Number.isInteger(eventTime) || eventTime < now - 7 * 24 * 60 * 60 || eventTime > now + 300) {
    return jsonResponse({ error: "invalid_event_time" }, 400);
  }
  let sourceUrl;
  try {
    sourceUrl = new URL(String(body.event_source_url || SITE_ORIGIN));
  } catch {
    return jsonResponse({ error: "invalid_source_url" }, 400);
  }
  if (sourceUrl.origin !== SITE_ORIGIN) return jsonResponse({ error: "invalid_source_origin" }, 400);
  const cookies = parseCookies(request.headers.get("cookie") || "");
  const userData = {
    client_user_agent: request.headers.get("user-agent") || "unknown"
  };
  const ip = request.headers.get("CF-Connecting-IP");
  if (ip) userData.client_ip_address = ip;
  if (cookies._fbp) userData.fbp = cookies._fbp;
  if (cookies._fbc) userData.fbc = cookies._fbc;
  else {
    const derivedFbc = makeFbc(sourceUrl, eventTime);
    if (derivedFbc) userData.fbc = derivedFbc;
  }
  if (body.page_id && eventName === "LeadSubmitted") {
    userData.page_id = String(body.page_id).slice(0, 100);
  }
  const event = {
    event_name: eventName,
    event_time: eventTime,
    event_id: eventId,
    action_source: "website",
    event_source_url: sourceUrl.href,
    referrer_url: request.headers.get("referer") || void 0,
    user_data: userData,
    custom_data: safeCustomData(body.custom_data)
  };
  if (eventName === "LeadSubmitted" && body.messaging_channel) {
    event.messaging_channel = String(body.messaging_channel).slice(0, 50);
  }
  if (!env.META_CAPI_ACCESS_TOKEN) {
    return new Response(null, {
      status: 204,
      headers: {
        "cache-control": PRIVATE_REVALIDATE,
        "x-capi-status": "not-configured"
      }
    });
  }
  const apiVersion = env.META_API_VERSION || "v25.0";
  const pixelId = env.META_PIXEL_ID || "1366628518782776";
  const payload = { data: [event] };
  if (env.META_TEST_EVENT_CODE) payload.test_event_code = env.META_TEST_EVENT_CODE;
  const url = `https://graph.facebook.com/${encodeURIComponent(apiVersion)}/${encodeURIComponent(pixelId)}/events?access_token=` + encodeURIComponent(env.META_CAPI_ACCESS_TOKEN);
  let meta;
  try {
    meta = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    });
  } catch {
    console.error(JSON.stringify({
      type: "meta_capi_network_error",
      event_name: eventName
    }));
    return jsonResponse({ error: "meta_unavailable" }, 502);
  }
  if (!meta.ok) {
    let metaError = {};
    try {
      const data = await meta.json();
      metaError = {
        code: data?.error?.code ?? null,
        subcode: data?.error?.error_subcode ?? null,
        type: String(data?.error?.type || "").slice(0, 80)
      };
    } catch {
    }
    console.error(JSON.stringify({
      type: "meta_capi_error",
      status: meta.status,
      event_name: eventName,
      ...metaError
    }));
    return jsonResponse({ error: "meta_rejected_event" }, 502);
  }
  return new Response(null, {
    status: 204,
    headers: { "cache-control": PRIVATE_REVALIDATE }
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Security headers (unchanged from original)
// ─────────────────────────────────────────────────────────────────────────────
function applyPageHeaders(response) {
  const headers = new Headers(response.headers);
  const vary = new Set(
    (headers.get("Vary") || "").split(",").map((value) => value.trim()).filter(Boolean)
  );
  vary.add("Accept-Encoding");
  headers.set("Vary", Array.from(vary).join(", "));
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  headers.set("X-Frame-Options", "SAMEORIGIN");
  headers.set("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  if (!headers.has("Cache-Control")) headers.set("Cache-Control", PAGE_CACHE_CONTROL);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Main fetch handler
// ─────────────────────────────────────────────────────────────────────────────
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const isLocalHost = url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]";

    // HTTP → HTTPS redirect (unchanged)
    if (url.protocol === "http:" && !isLocalHost) {
      url.protocol = "https:";
      return Response.redirect(url, 308);
    }

    // Crawler logging is observational only. It does not allow, block, challenge,
    // redirect, or otherwise modify crawler requests.
    const ua = request.headers.get("user-agent") || "";
    if (CRAWLER_RE.test(ua)) {
      console.log(JSON.stringify({
        type: "crawler",
        crawler: ua.slice(0, 180),
        path: url.pathname,
        method: request.method,
        ray: request.headers.get("cf-ray") || null
      }));
    }

    // Serve the site-owned robots.txt before API and asset routing.
    if (url.pathname === "/robots.txt") {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response("Method Not Allowed", {
          status: 405,
          headers: {
            "allow": "GET, HEAD",
            "content-type": "text/plain; charset=utf-8",
            "cache-control": "no-store",
            "x-content-type-options": "nosniff"
          }
        });
      }

      return new Response(request.method === "HEAD" ? null : ROBOTS_TXT, {
        status: 200,
        headers: {
          "content-type": "text/plain; charset=utf-8",
          "cache-control": "public, max-age=300, must-revalidate",
          "x-content-type-options": "nosniff"
        }
      });
    }

    // Meta CAPI endpoint (unchanged)
    if (url.pathname === "/api/meta/events") {
      return handleMetaCapi(request, env);
    }

    // Static assets (unchanged)
    const assetResponse = await env.ASSETS.fetch(request);
    return applyPageHeaders(assetResponse);
  }
};
