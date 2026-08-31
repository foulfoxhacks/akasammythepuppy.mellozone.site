# Changelog and blog publishing

Create Markdown files in `content/changelog/` or `content/blog/`. The public build is generated with `npm run build:content`.

Required front matter:

```yaml
---
title: ""
summary: ""
date: "YYYY-MM-DD"
updated: "YYYY-MM-DD"
slug: ""
draft: false
---
```

The filename is used as the slug when `slug` is omitted. Drafts are excluded. Published entries must contain Sammy's own final wording; the generator does not create post copy.

Optional first-party article image fields:

```yaml
image: "/assets/images/example.webp"
imageAlt: "Sammy's description of the image"
imageWidth: 1200
imageHeight: 675
```

When `image` is present, all four image fields are required. The asset must already exist under `/assets/images/`. The generator renders the image and caption in the article, uses it for Open Graph and Twitter cards, and includes the same visible, crawlable image in Article JSON-LD. Posts without a relevant original image remain valid and do not receive fabricated image markup.
