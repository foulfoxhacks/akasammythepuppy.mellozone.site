"""Builds one custom Gumroad product landing page per product, in the profile page's style.

Usage: python -I scripts/build_product_pages.py   (writes pages/products/<slug>.html)
Shared CSS is read from profile.html so every page matches the profile exactly.
Publish:  gumroad products page publish <product_id> pages/products/<slug>.html
"""
import html, os, re

HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "pages")
STORE = "https://akasammythepuppy.gumroad.com"
CDN = "https://public-files.gumroad.com/"

PRODUCTS = [
    dict(
        slug="chew-toy", id="SyJs0LIdHl-hu_h834eygQ==", url=STORE + "/l/sammyschewtoy",
        name1="Squeaky Chew", name2="Toy Bone", short="Squeaky Chew Toy Bone", price="$7.50",
        kicker="New: VRChat avatar accessory",
        lede="A soft white plush bone with teal and grey polka dots. It sits in your avatar's mouth, chews on its own, squeaks when you press the button, and you can grab it into your hand.",
        chips=["VRCFury", "Modular Avatar", "Manual setup", "Quest ready", "13 synced bits"],
        hero=("z2um2tdd78rqy6kooqpbu6icjknw", "The Squeaky Chew Toy Bone, a white plush bone with teal and grey polka dots", "1/1"),
        gallery=[
            ("4etcr73joh761mukof7g9utiuk2w", "The chew toy held in a VRChat avatar's mouth, three-quarter view"),
            ("grw6f7q8sv6c5c7rf11fusw2rcm8", "The chew toy gripped in a closed fist"),
            ("j3nkmzjsn61fk6icvgghcblz0zm6", "The chew toy from the front"),
            ("tcsjjzkg4hkyrty3u72hj9mx95uy", "The chew toy in the avatar's mouth, front view"),
            ("e6sjtjsvao845jfb5j7sehinm4qj", "The chew toy from above"),
        ],
        gallery_ratio="1/1",
        menu=[("Toy On / Off", "Show or hide the bone."),
              ("Chewing", "A gentle idle chew-and-squish animation you can switch off."),
              ("Squeak", "One squeak per press. Everyone nearby hears it."),
              ("Volume", "Turn the squeak up or down."),
              ("Grab Enabled", "Turn grabbing on or off.")],
        highlight_title="Grab it", highlight=[
            "Touch the toy and make a fist: it jumps into that hand.",
            "Open your hand: it goes back to your mouth.",
            "Everyone sees which hand is holding it, and only your own hands can grab it.",
            "The grip is fitted to your avatar's hand automatically at upload, so it sits in the fist on any base."],
        stats=[("1", "mesh"), ("1", "material"), ("~2.8k", "triangles"), ("13", "synced bits")],
        included=["VRChat-ChewToy.unitypackage (prefabs, model, textures, materials, animations, sound, menu icons)",
                  "FBX model inside the package, plus the ChewToy.blend source file",
                  "Quest / Android materials",
                  "Extra shapes: ring toy and nub ball",
                  "Install guide, VRCFury guide, Modular Avatar guide and troubleshooting"],
        requires=["Unity 2022.3 (VRChat Creator Companion project)", "VRChat Avatars SDK",
                  "VRCFury or Modular Avatar (both free in the VCC), or the manual setup",
                  "A humanoid avatar (for the mouth and hand placement)"],
        steps=["Add VRCFury or Modular Avatar to your project in the VCC.", "Import the .unitypackage.",
               "Drag the matching prefab onto your avatar and move it to the mouth.", "Upload."],
    ),
    dict(
        slug="star-pendant", id="mPqsaWhv5u3LOaTq46TQow==", url=STORE + "/l/sammyspendant",
        name1="Star", name2="Pendant", short="Star Pendant", price="$6+",
        kicker="VRChat avatar accessory",
        lede="A hand-built star pendant necklace: five glass petals in silver frames on a stitched black cord. Drop it on, press Auto Fit, upload.",
        chips=["VRCFury", "Modular Avatar", "AudioLink", "Auto-fit", "Pay what you want"],
        hero=("unlt7zmdusgl74iqm8a3foikb2zb", "The Star Pendant worn by a VRChat avatar", "16/9"),
        gallery=[
            ("bs4rqlsokrke2c4pfj4a2q1onub8", "Close-up of the Star Pendant charm"),
            ("qvkiyjz61390y672f9fy82m4558v", "The color picker: one slider, any hue"),
            ("ywkbjyp5pvpbzbinc3pitbj9hmsx", "Glow slider and AudioLink pulse"),
            ("kuw90znn3pn5qdm7th2mg536df9n", "Separate toggles for the pendant and the cord"),
            ("iwc5k39hc8gdze6m62i4xqx8ae2k", "Auto Fit on a plain avatar base with both installers"),
        ],
        gallery_ratio="16/9",
        menu=[("Pendant On / Off", "Show or hide the whole necklace."),
              ("Cord On / Off", "Wear just the charm."),
              ("Charm size", "A slider for the charm's size."),
              ("Color picker", "The full hue wheel, red-orange by default."),
              ("Glow", "From off to bright."),
              ("AudioLink + Rainbow", "The glass pulses outward with the music; rainbow keeps the colors cycling.")],
        highlight_title="Fits any avatar", highlight=[
            "Custom Assets Config window under Tools > FoulFoxHacks.",
            "Auto Fit measures your avatar's neck and chest and sizes the cord for you.",
            "Neck Size and Cord Length sliders, plus position, tilt, size, width and depth with live preview.",
            "Works with VRCFury or Modular Avatar, and shares one core with my other assets so they stack without clashing."],
        stats=[("~8.3k", "triangles"), ("1", "material"), ("28", "synced bits max"), ("2", "installers")],
        included=["StarPendant_by_Sammy_v1.0.0.unitypackage",
                  "Separate FBX + Blender source file",
                  "Layered Photoshop PSDs (color + mask)",
                  "Substance Painter kit (mesh, baked maps, setup guide)",
                  "Textures and a full setup guide"],
        requires=["Unity 2022.3 (VRChat Creator Companion project)", "VRChat Avatars SDK",
                  "VRCFury or Modular Avatar (both free in the VCC)",
                  "PC avatars. Quest shows a fallback material (custom shader)"],
        steps=["Add VRCFury or Modular Avatar in the VCC.", "Import the .unitypackage.",
               "Open Tools > FoulFoxHacks > Custom Assets Config.",
               "Select your avatar, press Add Star Pendant, adjust, upload."],
    ),
    dict(
        slug="laurel-crown", id="4cMU_VmA-CLUC0o3ItBy6A==", url=STORE + "/l/laurel-crown",
        name1="Laurel", name2="Crown", short="Laurel Crown", price="$0+",
        kicker="VRChat avatar accessory",
        lede="A hand-built golden laurel wreath for your VRChat avatar. Drop it on, press Auto Fit, upload. Done. Pay what you want, even nothing.",
        chips=["VRCFury", "AudioLink", "Auto-fit", "Color picker", "Pay what you want"],
        hero=("2o6qiwuyg8qu8zuoko743av8w2fw", "The Laurel Crown, a golden laurel wreath", "16/9"),
        gallery=[
            ("3br6a7iqvk6jyrjpk5ote2gv9iwj", "Any color you want: eight color presets of the crown"),
            ("o4sjj5e4635njbgop2ic2fjokwiw", "Fits any avatar: auto-fit, config window and fine tuning"),
            ("xjci448c0yhn5q9gczuu7i0hwd4u", "Glow and AudioLink: gold glow and rainbow AudioLink"),
        ],
        gallery_ratio="16/9",
        menu=[("Crown On / Off", "Show or hide the crown."),
              ("Size", "A slider from 0.5x to 2x."),
              ("Color picker", "The full hue wheel, gold by default."),
              ("Glow", "A glow slider."),
              ("AudioLink", "The leaves pulse to the music, base to tip."),
              ("Rainbow", "The colors keep cycling.")],
        highlight_title="Fits any avatar", highlight=[
            "Laurel Crown Config window under Tools > FoulFoxHacks.",
            "Auto Fit measures your avatar's head and sizes the crown for you.",
            "Fine-tune position, tilt, size, width, depth and leaf height with live preview.",
            "Each avatar gets its own material, menu and parameters, so different avatars can use different colors."],
        stats=[("~4.6k", "triangles"), ("1", "material"), ("1", "mesh"), ("27", "synced bits max")],
        included=["LaurelCrown_by_Sammy_v1.0.1.unitypackage", "FBX + Blender source file",
                  "Install guide, Terms of Use, Changelog"],
        requires=["Unity 2022.3 (VRChat Creator Companion project)", "VRChat Avatars SDK",
                  "VRCFury (free, add it from the VCC)",
                  "PC avatars. Quest/Android is not supported (custom shader)"],
        steps=["Add VRCFury to your project in the VCC.", "Import the .unitypackage.",
               "Open Tools > FoulFoxHacks > Laurel Crown Config.",
               "Select your avatar, press Add Laurel Crown, adjust, upload."],
    ),
]

EXTRA_CSS = """
/* ===== Product page ===== */
.p-hero{padding-block:clamp(2.5rem,6vw,4.5rem) clamp(3rem,7vw,5rem);border-bottom:1px solid color-mix(in srgb,var(--orange) 45%,transparent);position:relative;overflow:hidden;isolation:isolate}
.p-hero .orb.o1{right:6%;top:8%}.p-hero .orb.o2{right:46%;top:70%}.p-hero .orb.o3{right:-1.5rem;bottom:6%}
.p-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.05fr);gap:clamp(2rem,5vw,4rem);align-items:center}
.crumb{display:inline-flex;gap:.5rem;color:var(--muted);font-size:.8rem;font-weight:760;text-decoration:none;margin-bottom:1.2rem}
.crumb:hover{color:var(--gold)}
.p-hero h1{margin:0;font-weight:950;text-transform:uppercase;line-height:.88;letter-spacing:-.045em;font-size:clamp(3rem,8vw,5.6rem);color:var(--paper)}
.p-hero h1 span{display:block}
.p-hero h1 .grad{padding-left:clamp(1rem,4vw,2.4rem);background:var(--grad-hero);-webkit-background-clip:text;background-clip:text;color:transparent}
.buy-row{display:flex;flex-wrap:wrap;align-items:center;gap:1rem;margin:1.8rem 0 1.4rem}
.big-price{display:inline-flex;align-items:baseline;gap:.4rem;padding:.55rem 1rem;border:1px solid var(--cta-line);color:var(--paper);font-size:1.6rem;font-weight:950;letter-spacing:-.02em}
.big-price small{font-size:.72rem;font-weight:760;color:var(--muted);letter-spacing:.08em;text-transform:uppercase}
.p-chips{display:flex;flex-wrap:wrap;gap:.45rem}
.p-chips span{padding:.3rem .75rem;border:1px solid var(--line);border-radius:999px;background:var(--pill);font-size:.76rem;font-weight:760;color:var(--text)}
.p-shot{border-radius:.9rem;overflow:hidden;border:1px solid var(--line);box-shadow:var(--card-shadow);background:var(--surface)}
.p-shot img{width:100%;height:auto}
.g-3 .gallery{grid-template-columns:repeat(3,minmax(0,1fr))}.g-2 .gallery{grid-template-columns:repeat(2,minmax(0,1fr))}
@media (max-width: 900px){.g-3 .gallery{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width: 560px){.g-3 .gallery,.g-2 .gallery{grid-template-columns:1fr}}
.panel-note{margin:0;color:var(--muted)}
#more .products{grid-template-columns:repeat(auto-fill,minmax(min(100%,19rem),1fr))}
.product .shot img.wide{object-position:96% 50%}
.gallery{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,var(--g-min,17rem)),1fr));gap:clamp(.8rem,1.6vw,1.2rem)}
.gallery figure{margin:0;border-radius:.9rem;overflow:hidden;border:1px solid var(--line);background:var(--surface);box-shadow:var(--card-shadow)}
.gallery img{width:100%;height:auto;transition:transform .5s var(--ease)}
.gallery figure:hover img{transform:scale(1.03)}
.gallery figcaption{padding:.7rem .95rem;color:var(--muted);font-size:.82rem;border-top:1px solid var(--line)}
.split{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:clamp(1.5rem,4vw,3rem);align-items:start}
.panel{background:var(--raised);border:1px solid var(--line);border-radius:.9rem;padding:clamp(1.3rem,3vw,2rem);box-shadow:var(--card-shadow)}
.panel h3{margin:0 0 1rem;color:var(--paper);font-size:1.15rem;font-weight:900;text-transform:uppercase;letter-spacing:.02em}
.ticks{list-style:none;margin:0;padding:0;display:grid;gap:.7rem}
.ticks li{position:relative;padding-left:1.6rem}
.ticks li::before{content:"";position:absolute;left:0;top:.55em;width:.65rem;height:.65rem;border-radius:50%;background:radial-gradient(circle,#ffd8a8,var(--orange))}
.stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1px;margin-top:1.4rem;background:var(--line);border:1px solid var(--line);border-radius:.9rem;overflow:hidden}
.stats div{background:var(--raised);padding:1rem .8rem;text-align:center}
.stats b{display:block;color:var(--paper);font-size:1.5rem;font-weight:950;letter-spacing:-.03em}
.stats span{color:var(--muted);font-size:.75rem;font-weight:760;text-transform:uppercase;letter-spacing:.06em}
.steps{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,13rem),1fr));gap:clamp(.8rem,1.5vw,1.1rem);counter-reset:s}
.steps li{counter-increment:s;background:var(--raised);border:1px solid var(--line);border-radius:.9rem;padding:1.4rem 1.3rem;color:var(--text)}
.steps li::before{content:counter(s,decimal-leading-zero);display:block;margin-bottom:.6rem;font-size:2rem;font-weight:950;letter-spacing:-.04em;background:var(--grad-hero);-webkit-background-clip:text;background-clip:text;color:transparent}
.cta-band{text-align:center}
.cta-band h2{margin-inline:auto}
.cta-band .ctas{justify-content:center}
.cta-band .section-lede{margin-inline:auto}
@media (max-width: 900px){ .p-grid,.split{grid-template-columns:1fr} .p-grid .p-shot{order:-1} .stats{grid-template-columns:repeat(2,minmax(0,1fr))} }
"""


def e(s):
    return html.escape(s, quote=True)


def ascii_entities(s):
    return "".join(c if ord(c) < 128 else f"&#{ord(c)};" for c in s)


def shared_parts():
    prof = open(os.path.join(HERE, "profile.html"), encoding="ascii").read()
    css = re.search(r"<style>(.*?)</style>", prof, re.S).group(1)
    footer = re.search(r"(<footer class=\"site-footer\">.*?</footer>)", prof, re.S).group(1)
    return css, footer


def page(p, css, footer):
    others = [o for o in PRODUCTS if o is not p]
    img = lambda key: CDN + key
    shots = [p["hero"][:2]] + p["gallery"]
    gallery = "\n".join(
        f'<figure><img src="{img(k)}" alt="{e(a)}" loading="lazy"><figcaption>{e(a)}</figcaption></figure>'
        for k, a in shots)
    menu = "\n".join(f'<div class="feature"><b>{e(t)}</b><span>{e(d)}</span></div>' for t, d in p["menu"])
    ticks = lambda items: "\n".join(f"<li>{e(i)}</li>" for i in items)
    stats = "\n".join(f"<div><b>{e(v)}</b><span>{e(l)}</span></div>" for v, l in p["stats"])
    chips = "".join(f"<span>{e(c)}</span>" for c in p["chips"])
    more = "\n".join(f'''<li class="product"><a href="{o["url"]}">
  <div class="shot"><img class="{'wide' if o['hero'][2]=='16/9' else ''}" src="{img(o["hero"][0])}" alt="{e(o["hero"][1])}" loading="lazy"><span class="price">{e(o["price"])}</span></div>
  <div class="body"><h3>{e(o["short"])}</h3><p>{e(o["lede"][:150].rsplit(" ",1)[0])}...</p><span class="view">View product &#8594;</span></div></a></li>''' for o in others)
    g_min = "g-3" if len(shots) % 3 == 0 else "g-2"
    doc = f"""<!doctype html>
<html lang="en">
<head>
<style>{css}{EXTRA_CSS}</style>
</head>
<body>
<input type="checkbox" id="theme-flip" class="sr-only" aria-label="Switch light or dark mode">

<header class="site-header">
  <div class="header-inner">
    <a class="brand" href="{STORE}/">
      <img src="https://public-files.gumroad.com/anqdbilhuje7nsvyea0u6lttp464" alt="Sammy The Femboy Puppy">
      <span><b>Sammy The Femboy Puppy</b><small>Creator Shop</small></span>
    </a>
    <ul class="nav">
      <li class="m"><a href="{STORE}/#shop">All products</a></li>
      <li><a href="#renders">Renders</a></li>
      <li><a href="#features">Features</a></li>
      <li><a href="#included">What's included</a></li>
      <li><a href="#install">Install</a></li>
      <li class="m"><a class="hot" href="{p["url"]}" data-gumroad-action="buy">Buy now</a></li>
    </ul>
    <label class="theme-btn" for="theme-flip" title="Switch light or dark mode"><span class="sun">&#9728;</span><span class="moon">&#9790;</span><span class="sr-only">Switch light or dark mode</span></label>
  </div>
  <div class="ticker" aria-hidden="true">
    <div class="ticker-track">
      {"".join(f'<span><b>{e(a)}</b>{e(b)}</span><i>&#8226;</i>' for a, b in [("Real renders", "Every image is captured in-engine"), ("Works with", " / ".join(c for c in p["chips"] if c in ("VRCFury", "Modular Avatar"))), ("Price", p["price"]), ("#KeepItMello", "Remember you deserve to exist")] * 2)}
    </div>
  </div>
</header>

<main>
  <section class="p-hero" id="top">
    <span class="orb o1" aria-hidden="true"></span><span class="orb o2" aria-hidden="true"></span><span class="orb o3" aria-hidden="true"></span>
    <div class="wrap p-grid">
      <div>
        <a class="crumb" href="{STORE}/#shop">&#8592; Back to the shop</a>
        <p class="kicker">{e(p["kicker"])}</p>
        <h1><span>{e(p["name1"])}</span><span class="grad">{e(p["name2"])}</span></h1>
        <p class="lede">{e(p["lede"])}</p>
        <div class="buy-row">
          <span class="big-price"><span data-gumroad-field="price">{e(p["price"])}</span><small>USD</small></span>
          <a class="cta solid" href="{p["url"]}" data-gumroad-action="buy"><span>Buy now</span><span>&#8594;</span></a>
        </div>
        <div class="p-chips">{chips}</div>
      </div>
      <div class="p-shot"><img src="{img(p["hero"][0])}" alt="{e(p["hero"][1])}"></div>
    </div>
  </section>

  <section class="block" id="renders">
    <div class="wrap {g_min}">
      <span class="eyebrow">See it</span>
      <h2>Real<br>renders</h2>
      <p class="section-lede">Every image here is captured in Unity on a real avatar. No mockups.</p>
      <div class="gallery">
{gallery}
      </div>
    </div>
  </section>

  <section class="block alt" id="features">
    <div class="wrap">
      <span class="eyebrow">In-game menu</span>
      <h2>Your<br>controls</h2>
      <p class="section-lede">Everything lives in your radial menu, so you can change it in-game without re-uploading.</p>
      <div class="features">
{menu}
      </div>
    </div>
  </section>

  <section class="block" id="more-features">
    <div class="wrap split">
      <div>
        <span class="eyebrow">Why it's easy</span>
        <h2>{e(p["highlight_title"]) if len(p["highlight_title"]) <= 10 else e(p["highlight_title"]).replace(" ", "<br>", 1)}</h2>
        <ul class="ticks">
{ticks(p["highlight"])}
        </ul>
      </div>
      <div class="panel">
        <h3>Clean &amp; lightweight</h3>
        <p class="panel-note">Installed non-destructively: your own animators, menus and parameters are never edited.</p>
        <div class="stats">
{stats}
        </div>
      </div>
    </div>
  </section>

  <section class="block alt" id="included">
    <div class="wrap">
      <span class="eyebrow">The download</span>
      <h2>What's<br>included</h2>
      <div class="split">
        <div class="panel"><h3>In the box</h3><ul class="ticks">
{ticks(p["included"])}
        </ul></div>
        <div class="panel"><h3>Requirements</h3><ul class="ticks">
{ticks(p["requires"])}
        </ul></div>
      </div>
    </div>
  </section>

  <section class="block" id="install">
    <div class="wrap">
      <span class="eyebrow">Setup</span>
      <h2>Install in<br>{len(p["steps"])} steps</h2>
      <ol class="steps">
{ticks(p["steps"])}
      </ol>
    </div>
  </section>

  <section class="block alt cta-band" id="buy">
    <div class="wrap">
      <span class="eyebrow">Ready?</span>
      <h2>Get the<br>{e(p["short"])}</h2>
      <p class="section-lede">Instant download. Made with love by Sammy.</p>
      <div class="ctas">
        <a class="cta solid" href="{p["url"]}" data-gumroad-action="buy"><span>Buy now &#8212; <span data-gumroad-field="price">{e(p["price"])}</span></span><span>&#8594;</span></a>
        <a class="cta" href="{STORE}/#follow"><span>Follow for new drops</span><span>&#8599;</span></a>
      </div>
    </div>
  </section>

  <section class="block" id="more">
    <div class="wrap">
      <span class="eyebrow">More from the shop</span>
      <h2>You might<br>also like</h2>
      <ul class="products">
{more}
      </ul>
    </div>
  </section>
</main>

{footer}
</body>
</html>
"""
    return ascii_entities(doc)


def main():
    css, footer = shared_parts()
    out = os.path.join(HERE, "products")
    os.makedirs(out, exist_ok=True)
    for p in PRODUCTS:
        path = os.path.join(out, p["slug"] + ".html")
        open(path, "w", encoding="ascii").write(page(p, css, footer))
        print(p["id"], path)


if __name__ == "__main__":
    main()
