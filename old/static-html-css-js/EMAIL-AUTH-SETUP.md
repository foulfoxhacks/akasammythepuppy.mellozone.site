# Mellozone.site SPF, DKIM and DMARC setup

## First: inventory the real senders

Do not publish a guessed SPF record. SPF must contain every system that sends mail using `@mellozone.site`, and there must be **one SPF TXT record only** at the apex.

Run:

```powershell
powershell.exe -ExecutionPolicy Bypass `
  -File ".\CHECK-MELLOZONE-MAIL-DNS.ps1"
```

Copy the MX, apex TXT/SPF, and `_dmarc` output before changing DNS.

Also make a list of every outbound sender:
- Google Workspace / Gmail?
- Microsoft 365?
- Cloudflare Email Routing? (inbound forwarding only; it is not an outbound SPF sender)
- Resend?
- SendGrid?
- Mailgun?
- Brevo?
- Mailchimp?
- WordPress/contact-form provider?
- CRM/newsletter platform?
- Custom SMTP server?

## Recommended DMARC rollout

Create a dedicated reporting alias first, for example:

`dmarc-reports@mellozone.site`

Then in Cloudflare DNS:

**Type:** TXT  
**Name:** `_dmarc`  
**Initial value:**

```text
v=DMARC1; p=none; rua=mailto:dmarc-reports@mellozone.site; adkim=r; aspf=r; pct=100; fo=1
```

Keep `p=none` while you verify all legitimate sources.

After 7-14 days of clean reports:

```text
v=DMARC1; p=quarantine; rua=mailto:dmarc-reports@mellozone.site; adkim=r; aspf=r; pct=25; fo=1
```

Then raise `pct` to 100.

Final enforcement, once every legitimate sender passes aligned SPF or DKIM:

```text
v=DMARC1; p=reject; rua=mailto:dmarc-reports@mellozone.site; adkim=r; aspf=r; pct=100; fo=1
```

## SPF patterns

Use **only the pattern matching your actual outbound mail provider(s)**.

### Google Workspace only

```text
v=spf1 include:_spf.google.com ~all
```

After verification, consider:

```text
v=spf1 include:_spf.google.com -all
```

### Microsoft 365 only

```text
v=spf1 include:spf.protection.outlook.com ~all
```

After verification, consider `-all`.

### Multiple providers

Combine them into **one** SPF record, for example:

```text
v=spf1 include:_spf.google.com include:YOUR-OTHER-PROVIDER ~all
```

Never publish two separate `v=spf1` TXT records.

Keep the SPF expansion under the protocol's DNS-lookup limit.

## DKIM

SPF + DMARC is incomplete without DKIM.

Enable DKIM in each service that sends mail for `mellozone.site`, then publish the exact selector record that provider supplies, such as:

```text
selector1._domainkey.mellozone.site
```

Do not invent a DKIM public key.

## Alignment check

For a normal message from `person@mellozone.site`:

- visible From domain: `mellozone.site`
- SPF should authenticate a Return-Path domain aligned with `mellozone.site`, **or**
- DKIM `d=` should align with `mellozone.site`

DMARC passes when at least one aligned authentication path passes.

## Cloudflare notes

- TXT records must be DNS-only records; there is no proxy toggle for TXT.
- Cloudflare Email Routing can receive/forward mail but does not automatically authorize every outbound service.
- If you use Gmail/Outlook to send as a routed Mello Zone address, the sending provider still needs proper SPF/DKIM alignment.
