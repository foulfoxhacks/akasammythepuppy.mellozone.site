// The policy pages' shared facts, and the passages of the creator site's Terms of Service that apply
// to this site as written. Change the creator page first (astro/src/page-source/terms.html,
// effective November 4, 2026), then the quotation here.

/** The day these pages took effect. A change moves it and is recorded in the changelog. */
export const POLICY_EFFECTIVE = '2026-12-22';

export const CREATOR_TERMS_PATH = '/terms/';
export const CREATOR_PRIVACY_PATH = '/privacy/';

/** From the creator site's terms, "Content and ownership". */
export const TERMS_REUSE =
  'Any other reuse, including commercial use, merchandise, alterations or anything that implies an endorsement, needs Sammy’s permission first. Where a page or file states its own license, that license applies.';

/** From the creator site's terms, "Acceptable use". */
export const TERMS_ACCEPTABLE_USE = [
  'Do not try to disrupt the site, probe it for weaknesses or get around its security. Report security issues through the contact in security.txt.',
  'Automated access must follow robots.txt and must not overload the site.',
  'Do not impersonate Sammy or suggest an affiliation or endorsement that does not exist.'
];

/** From the creator site's terms, "Links to other websites". */
export const TERMS_LINKS = 'Links to other websites are provided for convenience. Their content and privacy practices are their own.';

/** From the creator site's terms, "Disclaimer". */
export const TERMS_DISCLAIMER = [
  'Nothing on this site is legal, medical, financial or mental health advice. Guides and project notes are shared as they are, and you use them at your own risk.',
  'The site is provided as it is and as available, without warranties of any kind, to the fullest extent the law allows. Sammy doesn’t promise that it will be uninterrupted, secure or error-free.'
];

/** From the creator site's terms, "Limitation of liability". */
export const TERMS_LIABILITY = [
  'To the fullest extent the law allows, Sammy isn’t liable for any indirect, incidental, special or consequential loss, or for loss of data, profits or goodwill, arising from your use of the site. This includes reliance on its content, third-party services and what other people post or do.',
  'Because the site is free, Sammy’s total liability for any claim is limited to US$100. Nothing here limits liability that can’t be limited by law, including for death or personal injury caused by negligence, for fraud, or for your rights as a consumer where you live.'
];

/** From the creator site's terms, "Governing law". */
export const TERMS_LAW = [
  'These terms are governed by the laws of the US state where Sammy lives, unless the law where you live gives you rights that can’t be waived.',
  'If part of these terms can’t be enforced, the rest still applies. If a translation of these terms differs from the English version, the English version applies.'
];
