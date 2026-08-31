$ErrorActionPreference = "Continue"

Write-Host ""
Write-Host "============================================"
Write-Host " MELLOZONE.SITE MAIL DNS AUDIT"
Write-Host "============================================"

function Show-Dns {
  param([string]$Name,[string]$Type)
  Write-Host ""
  Write-Host "[$Type] $Name"
  try {
    Resolve-DnsName $Name -Type $Type -ErrorAction Stop |
      Format-Table Name,Type,NameExchange,Preference,Strings -AutoSize
  } catch {
    Write-Host "No $Type answer or lookup failed: $($_.Exception.Message)"
  }
}

Show-Dns "mellozone.site" "MX"
Show-Dns "mellozone.site" "TXT"
Show-Dns "_dmarc.mellozone.site" "TXT"

Write-Host ""
Write-Host "Copy the MX, SPF/TXT and DMARC output back into ChatGPT."
Write-Host "Do not add a second SPF record. SPF must be one TXT record containing all authorized senders."
