// The look of the few admin pages the site Worker still draws: the security check and sign-in pages.
//
// Everything here is plain HTML and forms. Admin pages run no scripts (see ADMIN_CSP in
// admin-connections.js), so nothing on them may depend on one.

export function escapeHtml(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

const STYLES = `
:root{color-scheme:dark;--ink:#f7f3ea;--muted:#b9b2a6;--line:#39332c;--panel:#1b1814;--bg:#120f0c;--gold:#efba65;--bad:#f08a7a}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
main{max-width:46rem;margin:0 auto;padding:2rem 1rem}
h1{font-size:1.5rem;margin:0 0 .25rem}p{margin:.4rem 0}
.sub{color:var(--muted);margin-bottom:1.5rem}
article{border:1px solid var(--line);background:var(--panel);border-radius:12px;padding:1rem 1.1rem;margin:.75rem 0}
small{color:var(--muted);display:block;margin-top:.4rem}
button{font:inherit;cursor:pointer;background:var(--gold);color:#241c10;border:0;border-radius:8px;padding:.5rem 1rem;font-weight:600;min-height:2.5rem}
button.ghost{background:transparent;color:var(--ink);border:1px solid var(--line);font-weight:400}
.sign-in-choices{display:grid;gap:.6rem}.sign-in-choices button{width:100%}
form{display:inline-block;margin:.6rem .4rem 0 0}
.note{border-left:3px solid var(--gold);padding-left:.75rem;color:var(--muted);font-size:.92rem}
.note code{overflow-wrap:anywhere}
.error{border-left:3px solid var(--bad);padding-left:.75rem;color:var(--ink)}
a{color:var(--gold)}code{font-size:.9em}
:focus-visible{outline:3px solid var(--gold);outline-offset:2px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.gate{max-width:34rem;margin:8vh auto 0}
.gate-site{display:flex;align-items:center;gap:.7rem;margin-bottom:1.5rem;font-size:1.15rem;font-weight:700}
.gate-site img{border-radius:.7rem}
.gate h1{font-size:2rem}
.gate form{display:block;margin:1rem 0}
.gate .cf-turnstile{min-height:65px;margin-bottom:.9rem}
.gate details{margin-top:1.5rem;color:var(--muted)}
.gate summary{cursor:pointer;color:var(--ink)}
.code-input{font:inherit;padding:.3rem .5rem;margin:.5rem .5rem 0 0;border-radius:8px;border:1px solid var(--line);background:var(--bg);color:var(--ink)}
.code-input.totp{font-size:1.4rem;letter-spacing:.2em;width:9ch}
.gate-foot{margin-top:2rem;padding-top:1rem;border-top:1px solid var(--line);color:var(--muted);font-size:.85rem}
`;

/**
 * The pages this Worker still draws itself, all of them before or around signing in: the security
 * check, sign-in errors and "not configured". Every signed-in page is the console's (../admin).
 */
export function page(title, body) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>${escapeHtml(title)} · Sammy admin</title>
<style>${STYLES}</style></head><body><main>${body}</main></body></html>`;
}
