const attrValue = (attrs, name) => attrs.match(new RegExp(`\\b${name}=["']([^"']*)["']`, 'i'))?.[1] || '';
const escapeAttribute = (value) => String(value).replace(/&(?!(?:[a-z]+|#\d+|#x[\da-f]+);)/gi, '&amp;').replace(/"/g, '&quot;');
const addAttribute = (tag, name, value) => tag.replace(/\s*\/?>$/, (ending) => ` ${name}="${escapeAttribute(value)}"${ending}`);
const setAttribute = (tag, name, value) => {
  const matcher = new RegExp(`\\s${name}=["'][^"']*["']`, 'i');
  return matcher.test(tag) ? tag.replace(matcher, ` ${name}="${escapeAttribute(value)}"`) : addAttribute(tag, name, value);
};

export function normalizeTrackingPixel(tag) {
  const classes = attrValue(tag, 'class').split(/\s+/).filter(Boolean);
  if (!classes.includes('tracking-noscript-pixel')) return tag;

  let normalized = setAttribute(tag, 'alt', '');
  normalized = setAttribute(normalized, 'aria-hidden', 'true');
  normalized = setAttribute(normalized, 'role', 'presentation');
  return normalized;
}
