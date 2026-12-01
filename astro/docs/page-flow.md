# Page flow: the site-wide layout rework

Sammy asked on 2026-11-13 for "a full rework of each page's layout and content, so everything flows
properly", and on 2026-11-18 chose the direction: **tighter and continuous**. Sections sit at their
natural height with even spacing, keeping the site's colours, art and card style, so each page reads
as one story and ends by leading somewhere.

Copy rule (AGENTS.md rule 3): sections can be reordered, merged, respaced and given connecting
headings, but no new facts, numbers, credentials or testimonials, and nothing Sammy wrote is cut
without reason.

## The system

- `src/styles/site-flow.css` (generated to `site-flow.min.css`): the shared layout layer, loaded after
  a page's own stylesheet. Rhythm tokens (`--flow-section`, `--flow-stack`, `--flow-gap`), the page
  header, sections, splits, even grids and cards.
- `src/lib/page-flow.ts`: every page ends with **Where to next?**, three onward links chosen per page
  in `PAGE_NEXT`, each destination described once in `DESTINATIONS`. A page opts in by loading
  `site-flow.min.css` and putting `<!--page-next-->` just before `</main>`; the build fails if a page
  carries the marker without an entry.
- Spacing rules every page follows: no section forced to fill the screen (`min-height: 100svh` only
  for a page's opening), section padding no larger than `clamp(2.5rem, 4vw, 4rem)` around cards, and
  photos beside copy no taller than `min(70svh, 46rem)`.

## Audit (2026-11-18, 1440px wide)

| Page | Height | What breaks the flow |
| --- | --- | --- |
| `/` | 8,516px | Full-screen scenes left big empty bands; the latest content sat below Watch me live; no ending. **Done (pilot).** |
| `/about/` | 17,819px | An editorial story in a dozen typographic styles, each moment given a full screen; long empty stretches between short paragraphs. **Done (batch 1): 8,984px.** |
| `/work/` | 16,589px | Four jobs on one page: skills, a full copy of the social feeds (already on the home page), creative and development work, and a résumé (experience, credentials, education). **Done (batch 2): 13,932px**; `/projects/` and `/avatars/` end with Where to next?. |
| `/community/` | 10,554px | Long; Mello Zone details that belong on mellozone.site (rule 5) sit beside Sammy's own community work. **Done (batch 3): 9,531px with the ending.** |
| `/press/` | 6,395px | Consistent; needs only the shared rhythm and an ending. **Done (batch 3).** |
| `/schedule/`, `/live/`, `/connect/` | 4,800 to 5,800px | Consistent; shared rhythm and an ending. `/connect/` also has a performance follow-up (Lighthouse 89). **Done (batch 3)**, with `/media-kit/`. |
| `/blog/`, `/now/`, trust and policy pages | under 3,000px | Short and plain; an ending is the main gap. **Done (batch 4)**, with every post, changelog entry and the error page. |

## Batches

Each batch owns only its pages' sources, their stylesheet section and their translations. Nobody but
the foundation touches `site-flow.css`, `page-flow.ts`, `site-chrome.ts` or `PageDocument.astro`.

1. **Story: `/about/`.** Keep the story and every paragraph; bring its moments onto the shared rhythm
   and two type scales (display for chapter headings, body for the rest), so it reads as one long
   article instead of a slideshow. Target under 9,000px.
2. **Work: `/work/`, `/projects/`, `/avatars/`.** Lead with what Sammy does (skills, then the work
   itself), keep the résumé together at the end under one heading, and replace the full feed copy with
   the latest few items and a link to the home page's feed. Target under 9,000px.
3. **Community and live: `/community/`, `/schedule/`, `/live/`, `/connect/`, `/press/`, `/media-kit/`.**
   Shared rhythm and endings; on `/community/`, keep Sammy's own role and hand Mello Zone's joining,
   rules and events to mellozone.site links, as rule 5 asks.
4. **Updates and trust: `/blog/`, `/changelog/`, `/now/`, `/guestbook/`, `/buttons/`, and the trust and
   policy pages.** Shared header and ending only; their text is policy or authored posts and stays.

Each batch: screenshots at 1440, 1024, 768 and 375px before and after, translations for any new or
changed sentence in all seven languages, a changelog entry, and the full release sequence.
