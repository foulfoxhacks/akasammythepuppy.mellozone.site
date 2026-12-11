# Gumroad storefront pages

Custom HTML for Sammy's Gumroad store, [akasammythepuppy.gumroad.com](https://akasammythepuppy.gumroad.com). The pages follow the design of [akasammythepuppy.me](https://akasammythepuppy.me): dark ink and cream, heavy uppercase gradient headings, pill navigation, sharp-cornered calls to action, and a ticker. They are fully responsive, with light and dark mode (from the system setting, plus a toggle that needs no JavaScript).

This folder is a copy of what is published. Nothing here is deployed by this repository's workflows; the pages go live only through the Gumroad CLI.

| File | Published to |
| --- | --- |
| `profile.html` | The profile landing page, [akasammythepuppy.gumroad.com](https://akasammythepuppy.gumroad.com) |
| `products/chew-toy.html` | [Squeaky Chew Toy Bone](https://akasammythepuppy.gumroad.com/l/sammyschewtoy) |
| `products/star-pendant.html` | [Star Pendant](https://akasammythepuppy.gumroad.com/l/sammyspendant) |
| `products/laurel-crown.html` | [Laurel Crown](https://akasammythepuppy.gumroad.com/l/laurel-crown) |
| `build_product_pages.py` | Generates the three product pages |

## Editing and publishing

The profile page is edited by hand. Product pages are generated: each product is one entry in `PRODUCTS` in `build_product_pages.py`, and the shared CSS and footer are read from `profile.html`, so the pages always match.

```sh
python -I build_product_pages.py            # rewrites products/*.html
gumroad pages preview profile.html         # check what Gumroad's sanitizer changes
gumroad pages push profile profile.html    # publish the profile page
gumroad products page preview <product_id> products/<slug>.html
gumroad products page publish <product_id> products/<slug>.html
```

The product ids are in `build_product_pages.py`. To add a product, add an entry there, run the script, then publish its page.

## Gumroad's rules for custom pages

- Pages render in a sandboxed iframe (`/landing/embed`). **Only images on `public-files.gumroad.com` load**: product covers and thumbnails, or anything uploaded with `gumroad media upload`. Images from other sites, including akasammythepuppy.me, come up blank.
- `<meta>` and `<title>` are stripped, so the pages are written in plain ASCII, with every other character as an HTML entity. Set the search title and description with `gumroad pages seo profile`.
- Product pages use Gumroad's attributes: `data-gumroad-action="buy"` on the Buy links (Gumroad points them at checkout) and `data-gumroad-field="price"` for the live price.
- The profile page has no checkout. It links to the product pages, and its email signup is a `<form data-gumroad-follow>` with a `data-gumroad-follow-message` element for the confirmation.
- The pages use no inline `style` attributes or scripts, only classes in the page's `<style>` block. Whether the sanitizer would keep inline styles is untested.

All product images are real in-engine Unity renders. No mockups.
