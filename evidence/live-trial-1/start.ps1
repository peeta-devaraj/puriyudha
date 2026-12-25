# Starts the first live trial with exactly the approved limits: typed only,
# 10 requests including retries, 0.25 rupees estimated. The key is typed hidden, is
# never written to a file or shown, and is removed when the server stops.
Set-Location (Join-Path $PSScriptRoot '..\..')

Write-Host ''
Write-Host 'FIRST LIVE TRIAL: 10 requests, 0.25 rupees estimated, typed only.'
Write-Host ''
Write-Host 'Step 1 of 2. In https://indus.sarvam.ai check both settings:'
Write-Host '  - Settings, Workspace, Data policy, Product overrides: Model APIs = No retention (0 days)'
Write-Host '  - Settings, Organisation, General: Model training = Off'
$seen = Read-Host 'Type yes if you have seen both today'
if ($seen.Trim() -ne 'yes') { Write-Host 'Nothing was started.'; return }

Write-Host ''
Write-Host 'Step 2 of 2. Paste your Sarvam key. Only stars are shown.'
try {
  $env:SARVAM_API_KEY = [Net.NetworkCredential]::new('', (Read-Host 'Sarvam key' -AsSecureString)).Password.Trim()
  $env:APPROVED_PLAY_ATTEMPTS = '10'
  $env:APPROVED_PLAY_BUDGET_INR = '0.25'
  $env:PLAY_DATA_SETTINGS_CHECKED = Get-Date -Format 'yyyy-MM-dd'
  node scripts/serve.ts --live
} finally {
  Remove-Item Env:SARVAM_API_KEY, Env:APPROVED_PLAY_ATTEMPTS, Env:APPROVED_PLAY_BUDGET_INR, Env:PLAY_DATA_SETTINGS_CHECKED -ErrorAction SilentlyContinue
  Write-Host 'The server has stopped and the key is removed from this window.'
}
