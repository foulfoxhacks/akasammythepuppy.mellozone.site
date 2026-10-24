export const LAYOUT_SAFETY_STYLE = `<style data-layout-safety>
html,body{width:100%;min-width:0;max-width:100%}
:where(.photo-carousel-track,.community-photo-mosaic,.community-moment-run):focus-visible{outline:3px solid #ffcb6b;outline-offset:4px}
.embed-consent{display:grid;place-content:center;gap:1rem;min-block-size:280px;padding:2rem;text-align:center;border:1px solid #8c6735;background:#110c07;color:#fff4e4}
.embed-consent button{font:inherit;color:inherit;border:1px solid #ffcb6b;background:#34210d;padding:1rem;cursor:pointer}
.embed-consent button:focus-visible{outline:3px solid #ffcb6b;outline-offset:4px}
.embed-consent[hidden],iframe[data-embed-src][hidden]{display:none!important}
body{overflow-x:clip}
/* Hash navigation needs final geometry before the browser positions its target.
   Only untargeted Work visits may defer offscreen section layout. */
.work-page:not(:has(:target)) .work-content>section{content-visibility:auto;contain-intrinsic-block-size:auto 1800px}
@media(min-width:42.01rem){.work-page:not(:has(:target)) .work-content>section{contain-intrinsic-block-size:auto 1000px}}
@media print{.work-page .work-content>section{content-visibility:visible;contain-intrinsic-block-size:none}}
body>:where(header,main,footer){max-width:100%}
:where(.header-inner,.site-footer-inner,.section-inner,.page-hero-inner,.page-content,.work-content,.work-jump-nav,.feed-shell,.links-content,.about-hero-grid,.about-v11-content,.community-page-content,.schedule-hero-inner,.schedule-v12-content,.connect-v13-hero-inner,.connect-v13-content,.connect-v13-community-inner,.live-status-hero,.live-explainer,.content-index,.content-article){min-width:0}
:where(.brand,.brand-copy,.site-nav,.site-nav ul,.site-nav li,.scene-copy,.feed-heading,.social-rail,.social-feed-grid,.social-feed-grid-inner,.social-feed-card,.feed-card-body,.platform-feed-directory,.platform-feed-panel,.platform-feed-header,.platform-feed-identity,.platform-feed-identity>span,.carousel-track,.content-list,.content-card,.content-body,.footer-links){min-width:0;max-width:100%}
:where(.hero-content,.scene-copy,.links-content,.feed-heading,.page-hero-inner,.about-v11-content,.schedule-hero-inner,.connect-v13-hero-copy,.live-status-copy,.content-card,.content-article) :where(h1,h2,h3){max-width:100%;overflow-wrap:break-word}
:where(.social-rail a,.feed-source-links a,.social-feed-card,.platform-feed-header>a,.footer-links a){min-width:0;max-width:100%}
.hero-content h1{max-width:min(9ch,100%)}
.feed-card-title{overflow-wrap:anywhere}
.feed-card-meta{flex-wrap:wrap}
.creator-home .feed-shell{padding-block-end:clamp(2.5rem,4vw,4rem)}
.creator-home .feed-platform{display:inline-flex;align-items:center;gap:.38rem}
.creator-home .feed-platform img{position:static;width:.92rem;height:.92rem;flex:0 0 .92rem;object-fit:contain;filter:invert(1);transform:none}
@media(min-width:64.01rem){.schedule-patterns-lead h2{font-size:clamp(2.7rem,5vw,4.35rem)}}
@media(max-width:64rem){.creator-home .site-nav{max-width:calc(100vw - 1.2rem);max-height:calc(100dvh - var(--header-height) - 1rem);overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain}}
@media(max-width:58rem){.inner-page .site-nav{max-width:calc(100vw - 1.2rem);max-height:calc(100dvh - var(--header-height) - 1rem);overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain}}
@media(max-width:42rem){.creator-home :where(.scene-copy h2,.links-content h2,.feed-heading h2){max-width:100%;font-size:clamp(2.4rem,13vw,5.2rem)}.inner-page h1{max-width:100%;font-size:clamp(3rem,14vw,5.5rem);overflow-wrap:break-word}}
@media(max-width:24rem){.header-inner{gap:.5rem}.brand-mark{width:2.3rem;height:2.3rem}.brand-copy strong{max-width:calc(100vw - 7.4rem)!important;font-size:.75rem!important}.brand-copy small{font-size:.53rem!important}.creator-home :where(.scene-copy h2,.links-content h2,.feed-heading h2){font-size:clamp(2.15rem,12vw,3rem);letter-spacing:-.045em}.inner-page h1{font-size:clamp(2.5rem,13vw,4.5rem);letter-spacing:-.045em}.social-rail{grid-template-columns:1fr}.platform-feed-panel{padding:.85rem}.platform-feed-identity{width:100%}.feed-card-meta{align-items:flex-start}.footer-links{grid-template-columns:1fr}}
@media(max-height:36rem) and (max-width:64rem){.creator-home .site-nav a,.inner-page .site-nav a{min-height:2.3rem;padding-block:.42rem}}
</style>`;
