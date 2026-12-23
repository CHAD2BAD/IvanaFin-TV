# IvanaFin server setup: everything Discover needs, on a Windows PC that already has Jellyfin and Docker Desktop.
#
#   powershell -ExecutionPolicy Bypass -File setup.ps1
#
# It asks for your Jellyfin administrator name and password (used once, never saved), then
#   - makes the folders C:\Media\Movies, C:\Media\Shows and C:\Media\Downloads, and Jellyfin libraries for them
#   - starts Seerr, Radarr, Sonarr, Prowlarr, qBittorrent, Cleanuparr, Bazarr, FlareSolverr, Recyclarr and the
#     IvanaFin Seerr helper in Docker, and connects them
#   - adds the Jellyfin Enhanced plugin and connects it to Seerr, and IvanaFin for Jellyfin in the browser
#     (Jellyfin restarts twice; -NoWeb leaves the browser version out)
#   - writes every address, login and API key to "IvanaFin logins.txt" on the desktop
# Safe to run again: what is already there is kept. Everything except the helper (port 5056) only answers on this PC.
# Without questions: -User <name>, and the password in the environment variable JELLYFIN_PASSWORD.
[CmdletBinding()]
param(
    [string]$Jellyfin = 'http://localhost:8096',
    [string]$User,
    [string]$Media = 'C:\Media',
    [string]$Folder = "$env:LOCALAPPDATA\IvanaFinServer",
    [string]$Project = 'ivanafin-server',
    [string]$LoginsFile = (Join-Path ([Environment]::GetFolderPath('Desktop')) 'IvanaFin logins.txt'),
    [switch]$NoWeb,
    [int]$PortShift = 0          # for trying it out next to an existing setup
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
$Jellyfin = $Jellyfin.Trim().TrimEnd('/')

function Step($t) { Write-Host "`n$t" -ForegroundColor Cyan }
function Good($t) { Write-Host "  OK  $t" -ForegroundColor Green }
function Stop-Setup($t) { Write-Host "`nSTOPPED: $t" -ForegroundColor Yellow; exit 1 }
trap { Write-Host "`nSTOPPED: $_" -ForegroundColor Yellow; Write-Host 'You can fix that and run this again: finished parts are kept.'; exit 1 }

function Call($method, $url, $body, $headers, $session) {
    $p = @{ Method = $method; Uri = $url; UseBasicParsing = $true; TimeoutSec = 60 }
    if ($headers) { $p.Headers = $headers }
    if ($session) { $p.WebSession = $session }
    if ($null -ne $body) { $p.Body = [Text.Encoding]::UTF8.GetBytes((ConvertTo-Json -InputObject $body -Depth 30)); $p.ContentType = 'application/json' }
    try { $r = Invoke-RestMethod @p } catch {
        $m = $_.Exception.Message; if ($_.ErrorDetails.Message) { $m += ' ' + $_.ErrorDetails.Message }
        throw "$method $url did not work: $m"
    }
    # (a list comes out one by one, also in Windows PowerShell)
    $r | ForEach-Object { $_ }
}
function Wait-For($what, [scriptblock]$test, $seconds = 180) {
    $end = (Get-Date).AddSeconds($seconds)
    while ((Get-Date) -lt $end) { try { if (& $test) { return } } catch {}; Start-Sleep 2 }
    throw "$what did not start in time."
}
function New-Key { [guid]::NewGuid().ToString('N') }

# ---- 1. what has to be there already
Step '1 of 8  Checking this PC'
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { Stop-Setup 'Docker Desktop is not installed. Install it, restart the PC, and run this again.' }
cmd /c 'docker info >nul 2>nul'
if ($LASTEXITCODE) { Stop-Setup 'Docker Desktop is not running. Open it, wait until it says "Engine running", and run this again.' }
Good 'Docker is running'
try { $info = Call Get "$Jellyfin/System/Info/Public" } catch { Stop-Setup "Jellyfin does not answer at $Jellyfin. Start Jellyfin (Start menu > Jellyfin) and run this again." }
if (-not $info.StartupWizardCompleted) { Stop-Setup "Finish Jellyfin's first-time setup at $Jellyfin in your browser, then run this again." }
Good "Jellyfin $($info.Version) is running"

if (-not $User) { $User = Read-Host '  Your Jellyfin user name' }
$pass = $env:JELLYFIN_PASSWORD
if ($null -eq $pass) {
    $sec = Read-Host '  Your Jellyfin password (nothing shows while you type)' -AsSecureString
    $pass = (New-Object Net.NetworkCredential('', $sec)).Password
}
$client = 'MediaBrowser Client="IvanaFin setup", Device="PC", DeviceId="ivanafin-setup", Version="1"'
try { $login = Call Post "$Jellyfin/Users/AuthenticateByName" @{ Username = $User; Pw = $pass } @{ Authorization = $client } }
catch { Stop-Setup 'Jellyfin does not accept that name and password. Run this again and type them carefully.' }
if (-not $login.User.Policy.IsAdministrator) { Stop-Setup "$User is not an administrator in Jellyfin. Use the account you made when you installed Jellyfin." }
$jf = @{ Authorization = "$client, Token=`"$($login.AccessToken)`"" }
Good "Signed in as $User"

# ---- 2. folders and libraries
Step '2 of 8  Folders and Jellyfin libraries'
foreach ($d in 'Movies', 'Shows', 'Downloads') { New-Item -ItemType Directory -Force (Join-Path $Media $d) | Out-Null }
Good "$Media\Movies, $Media\Shows, $Media\Downloads"
$libs = @(Call Get "$Jellyfin/Library/VirtualFolders" $null $jf)
foreach ($l in @(@('Movies', 'movies'), @('Shows', 'tvshows'))) {
    $path = Join-Path $Media $l[0]
    if ($libs | Where-Object { $_.Locations -contains $path }) { Good "Library for $path is there"; continue }
    $name = $l[0]; if ($libs | Where-Object { $_.Name -eq $name }) { $name = "$name (new)" }
    Call Post "$Jellyfin/Library/VirtualFolders?name=$([uri]::EscapeDataString($name))&collectionType=$($l[1])&refreshLibrary=false" @{ LibraryOptions = @{ EnableRealtimeMonitor = $true; PathInfos = @(@{ Path = $path }) } } $jf | Out-Null
    Good "Library `"$name`" added"
}

# (Jellyfin skips a folder that is completely empty, and then doesn't notice what arrives in it later: so put
#  a small file in each, and have it scanned once)
foreach ($d in 'Movies', 'Shows') {
    $note = Join-Path (Join-Path $Media $d) 'README.txt'
    if (-not (Test-Path $note)) { "Put your $($d.ToLower()) here, each in its own folder.`r`nKeep this file: Jellyfin skips a folder that is completely empty." | Set-Content $note -Encoding ASCII }
}
Call Post "$Jellyfin/Library/Refresh" $null $jf | Out-Null

# ---- 3. the programs
Step '3 of 8  Downloading and starting the programs (the first time takes a few minutes)'
New-Item -ItemType Directory -Force $Folder, "$Folder\helper", "$Folder\recyclarr" | Out-Null
$envFile = "$Folder\.env"; $keys = @{}
if (Test-Path $envFile) { Get-Content $envFile | ForEach-Object { if ($_ -match '^(\w+)=(.*)$') { $keys[$matches[1]] = $matches[2] } } }
foreach ($k in 'RADARR_KEY', 'SONARR_KEY', 'PROWLARR_KEY', 'SEERR_KEY', 'QBIT_PASSWORD', 'CLEANUPARR_PASSWORD') { if (-not $keys[$k]) { $keys[$k] = New-Key } }
$port = @{}; foreach ($p in @{ seerr = 5055; helper = 5056; radarr = 7878; sonarr = 8989; prowlarr = 9696; qbit = 8085; cleanuparr = 11011; bazarr = 6767 }.GetEnumerator()) { $port[$p.Key] = $p.Value + $PortShift }
$jfPort = ([uri]$Jellyfin).Port
$keys.MEDIA = $Media.Replace('\', '/')
($keys.GetEnumerator() | Sort-Object Name | ForEach-Object { "$($_.Key)=$($_.Value)" }) | Set-Content $envFile -Encoding ASCII
Invoke-WebRequest 'https://raw.githubusercontent.com/CHAD2BAD/IvanaFin-TV/main/seerr-helper/main.ts' -OutFile "$Folder\helper\main.ts" -UseBasicParsing
function Arr($n, $cap, $in, $vol) { @"
  ${n}:
    image: lscr.io/linuxserver/${n}:latest
    restart: unless-stopped
    environment:
      ${cap}__AUTH__APIKEY: `${${cap}_KEY}
      ${cap}__AUTH__METHOD: External
    ports: ["127.0.0.1:$($port[$n]):$in"]
    volumes: ["${n}:/config"$vol]
    extra_hosts: ["host.docker.internal:host-gateway"]
"@ }
$mediaVol = ', "${MEDIA}:/media"'
@"
# made by IvanaFin's setup.ps1 - running it again writes this file again
name: $Project
services:
  seerr:
    image: ghcr.io/seerr-team/seerr:latest
    init: true
    restart: unless-stopped
    environment:
      API_KEY: `${SEERR_KEY}
    ports: ["127.0.0.1:$($port.seerr):5055"]
    volumes: ["seerr:/app/config"]
    extra_hosts: ["host.docker.internal:host-gateway"]
$(Arr radarr RADARR 7878 $mediaVol)
$(Arr sonarr SONARR 8989 $mediaVol)
$(Arr prowlarr PROWLARR 9696 '')
  qbittorrent:
    image: lscr.io/linuxserver/qbittorrent:latest
    restart: unless-stopped
    environment:
      WEBUI_PORT: "$($port.qbit)"
    ports: ["127.0.0.1:$($port.qbit):$($port.qbit)"]
    volumes: ["qbittorrent:/config"$mediaVol]
  cleanuparr:
    image: ghcr.io/cleanuparr/cleanuparr:latest
    restart: unless-stopped
    ports: ["127.0.0.1:$($port.cleanuparr):11011"]
    volumes: ["cleanuparr:/config"]
  bazarr:
    image: lscr.io/linuxserver/bazarr:latest
    restart: unless-stopped
    ports: ["127.0.0.1:$($port.bazarr):6767"]
    volumes: ["bazarr:/config"$mediaVol]
  flaresolverr:
    image: ghcr.io/flaresolverr/flaresolverr:latest
    restart: unless-stopped
  recyclarr:
    image: ghcr.io/recyclarr/recyclarr:8
    restart: unless-stopped
    volumes: ["./recyclarr:/config"]
  helper:
    image: denoland/deno:2.9.8
    init: true
    restart: unless-stopped
    command: run --allow-net --allow-env /app/main.ts
    environment:
      SEERR: http://seerr:5055
      JELLYFIN: http://host.docker.internal:$jfPort
      SEERR_KEY: `${SEERR_KEY}
    ports: ["$($port.helper):5056"]
    volumes: ["./helper:/app:ro"]
    extra_hosts: ["host.docker.internal:host-gateway"]
volumes: { seerr: {}, radarr: {}, sonarr: {}, prowlarr: {}, qbittorrent: {}, cleanuparr: {}, bazarr: {} }
"@ | Set-Content "$Folder\compose.yaml" -Encoding ASCII
# (docker writes its progress as errors: collect everything, and look at the exit code)
function Compose {
    $ErrorActionPreference = 'Continue'
    & docker compose --project-directory $Folder -f "$Folder\compose.yaml" @args 2>&1 | ForEach-Object { "$_" }
}
# quality: the TRaSH Guides' 1080p profiles (Recyclarr keeps them up to date every night)
@"
radarr:
  films:
    base_url: http://radarr:7878
    api_key: $($keys.RADARR_KEY)
    quality_definition: { type: movie }
    quality_profiles:
      - trash_id: d1d67249d3890e49bc12e275d989a7e9
        reset_unmatched_scores: { enabled: true }
sonarr:
  shows:
    base_url: http://sonarr:8989
    api_key: $($keys.SONARR_KEY)
    quality_definition: { type: series }
    quality_profiles:
      - trash_id: 72dae194fc92bf828f32cde7744e51a1
        reset_unmatched_scores: { enabled: true }
"@ | Set-Content "$Folder\recyclarr\recyclarr.yml" -Encoding ASCII
$out = Compose up -d --quiet-pull
if ($LASTEXITCODE) { throw "Docker could not start the programs:`n$($out | Select-Object -Last 6 | Out-String)" }
$u = @{}; foreach ($k in $port.Keys) { $u[$k] = "http://localhost:$($port[$k])" }
$rk = @{ 'X-Api-Key' = $keys.RADARR_KEY }; $sk = @{ 'X-Api-Key' = $keys.SONARR_KEY }; $pk = @{ 'X-Api-Key' = $keys.PROWLARR_KEY }; $ek = @{ 'X-Api-Key' = $keys.SEERR_KEY }
Wait-For 'Radarr' { Call Get "$($u.radarr)/api/v3/system/status" $null $rk }
Wait-For 'Sonarr' { Call Get "$($u.sonarr)/api/v3/system/status" $null $sk }
Wait-For 'Prowlarr' { Call Get "$($u.prowlarr)/api/v1/system/status" $null $pk }
Wait-For 'Seerr' { Call Get "$($u.seerr)/api/v1/settings/public" }
Wait-For 'Cleanuparr' { Call Get "$($u.cleanuparr)/api/auth/status" }
Wait-For 'Bazarr' { Invoke-WebRequest $u.bazarr -UseBasicParsing }
Good 'All programs are running'

# ---- 4. connect the download side
Step '4 of 8  Connecting Radarr, Sonarr, Prowlarr and qBittorrent'
function Enter-Qbit($pw) {
    try {
        Invoke-WebRequest "$($u.qbit)/api/v2/auth/login" -Method Post -Body @{ username = 'admin'; password = $pw } -Headers @{ Referer = $u.qbit } -SessionVariable s -UseBasicParsing | Out-Null
        Invoke-WebRequest "$($u.qbit)/api/v2/app/version" -WebSession $s -UseBasicParsing | Out-Null
        $s
    } catch { $null }
}
Wait-For 'qBittorrent' { try { Invoke-WebRequest $u.qbit -UseBasicParsing | Out-Null; $true } catch { [bool]$_.Exception.Response } }
$q = Enter-Qbit $keys.QBIT_PASSWORD
if (-not $q) {
    # a new qBittorrent writes a temporary password in its log
    $log = Compose logs --no-color qbittorrent | Out-String
    $tmp = [regex]::Matches($log, 'temporary password[^:]*:\s*(\S+)')
    if ($tmp.Count) { $q = Enter-Qbit $tmp[$tmp.Count - 1].Groups[1].Value }
    if (-not $q) { throw 'qBittorrent did not let the setup in.' }
    $prefs = @{ web_ui_password = $keys.QBIT_PASSWORD; save_path = '/media/Downloads' } | ConvertTo-Json -Compress
    Invoke-WebRequest "$($u.qbit)/api/v2/app/setPreferences" -Method Post -Body @{ json = $prefs } -WebSession $q -Headers @{ Referer = $u.qbit } -UseBasicParsing | Out-Null
    if (-not (Enter-Qbit $keys.QBIT_PASSWORD)) { throw 'qBittorrent did not take its new password.' }
}
Good 'qBittorrent'
function Set-Fields($schema, $values) { foreach ($f in $schema.fields) { if ($values.ContainsKey($f.name)) { $f | Add-Member -Force NoteProperty value $values[$f.name] } } }
foreach ($a in @(@('Radarr', $u.radarr, $rk, '/media/Movies', 'movieCategory', 'radarr'), @('Sonarr', $u.sonarr, $sk, '/media/Shows', 'tvCategory', 'sonarr'))) {
    $api = "$($a[1])/api/v3"
    if (-not (Call Get "$api/rootfolder" $null $a[2] | Where-Object { $_.path.TrimEnd('/') -eq $a[3] })) { Call Post "$api/rootfolder" @{ path = $a[3] } $a[2] | Out-Null }
    if (-not (Call Get "$api/downloadclient" $null $a[2] | Where-Object { $_.implementation -eq 'QBittorrent' })) {
        $s = Call Get "$api/downloadclient/schema" $null $a[2] | Where-Object { $_.implementation -eq 'QBittorrent' } | Select-Object -First 1
        Set-Fields $s @{ host = 'qbittorrent'; port = $port.qbit; username = 'admin'; password = $keys.QBIT_PASSWORD; $a[4] = $a[5] }
        $s | Add-Member -Force NoteProperty name 'qBittorrent'; $s | Add-Member -Force NoteProperty enable $true
        Call Post "$api/downloadclient" $s $a[2] | Out-Null
    }
    Good "$($a[0]) saves to $($a[3].Replace('/media', $Media).Replace('/', '\'))"
}
# finished films and episodes: tell Jellyfin (it doesn't notice files that Docker writes)
$app = 'Radarr and Sonarr'
function Key { Call Get "$Jellyfin/Auth/Keys" $null $jf | ForEach-Object { $_.Items } | Where-Object { $_.AppName -eq $app } | Select-Object -First 1 }
if (-not (Key)) { Call Post "$Jellyfin/Auth/Keys?app=$([uri]::EscapeDataString($app))" $null $jf | Out-Null }
$jfKey = (Key).AccessToken
foreach ($a in @(@($u.radarr, $rk), @($u.sonarr, $sk))) {
    $api = "$($a[0])/api/v3/notification"
    if (Call Get $api $null $a[1] | Where-Object { $_.implementation -eq 'MediaBrowser' }) { continue }
    $s = Call Get "$api/schema" $null $a[1] | Where-Object { $_.implementation -eq 'MediaBrowser' } | Select-Object -First 1
    Set-Fields $s @{ host = 'host.docker.internal'; port = $jfPort; apiKey = $jfKey; updateLibrary = $true; mapFrom = '/media/'; mapTo = "$($Media.TrimEnd('\'))\" }
    $s | Add-Member -Force NoteProperty name 'Jellyfin'
    foreach ($on in 'onDownload', 'onUpgrade', 'onRename', 'onImportComplete', 'onMovieDelete', 'onMovieFileDelete', 'onSeriesDelete', 'onEpisodeFileDelete') { if ($s.PSObject.Properties[$on]) { $s.$on = $true } }
    Call Post $api $s $a[1] | Out-Null
}
Good 'Finished downloads are added to Jellyfin'
$apps = @(Call Get "$($u.prowlarr)/api/v1/applications" $null $pk)
foreach ($a in @(@('Radarr', 'http://radarr:7878', $keys.RADARR_KEY), @('Sonarr', 'http://sonarr:8989', $keys.SONARR_KEY))) {
    if ($apps | Where-Object { $_.implementation -eq $a[0] }) { continue }
    $s = Call Get "$($u.prowlarr)/api/v1/applications/schema" $null $pk | Where-Object { $_.implementation -eq $a[0] } | Select-Object -First 1
    Set-Fields $s @{ prowlarrUrl = 'http://prowlarr:9696'; baseUrl = $a[1]; apiKey = $a[2] }
    $s | Add-Member -Force NoteProperty name $a[0]; $s | Add-Member -Force NoteProperty syncLevel 'fullSync'
    Call Post "$($u.prowlarr)/api/v1/applications" $s $pk | Out-Null
}
Good 'Prowlarr is connected to both'
if (-not (Call Get "$($u.prowlarr)/api/v1/indexerproxy" $null $pk | Where-Object { $_.implementation -eq 'FlareSolverr' })) {
    $tag = Call Get "$($u.prowlarr)/api/v1/tag" $null $pk | Where-Object { $_.label -eq 'flaresolverr' } | Select-Object -First 1
    if (-not $tag) { $tag = Call Post "$($u.prowlarr)/api/v1/tag" @{ label = 'flaresolverr' } $pk }
    $s = Call Get "$($u.prowlarr)/api/v1/indexerproxy/schema" $null $pk | Where-Object { $_.implementation -eq 'FlareSolverr' } | Select-Object -First 1
    Set-Fields $s @{ host = 'http://flaresolverr:8191/' }
    $s | Add-Member -Force NoteProperty name 'FlareSolverr'; $s | Add-Member -Force NoteProperty tags @($tag.id)
    Call Post "$($u.prowlarr)/api/v1/indexerproxy?forceSave=true" $s $pk | Out-Null
}
Good 'FlareSolverr (for indexers with the tag flaresolverr)'
$out = Compose run --rm recyclarr sync
if ($LASTEXITCODE) { Write-Host '  --  Recyclarr could not fetch its quality settings now. It tries again every night.' -ForegroundColor Yellow }
else { Good 'Recyclarr: 1080p quality settings' }

# ---- 5. Seerr
Step '5 of 8  Seerr'
$se = "$($u.seerr)/api/v1"
if (-not (Call Get "$se/settings/public").initialized) {
    $web = New-Object Microsoft.PowerShell.Commands.WebRequestSession
    $b = @{ username = $User; password = $pass; email = 'admin@example.com' }
    $new = $b + @{ hostname = 'host.docker.internal'; port = $jfPort; useSsl = $false; urlBase = ''; serverType = 2 }
    # (a second run after a stop halfway: Seerr knows the address already and doesn't want it again)
    try { Call Post "$se/auth/jellyfin" $new $null $web | Out-Null }
    catch { if ("$_" -match 'already configured') { Call Post "$se/auth/jellyfin" $b $null $web | Out-Null } else { throw } }
    foreach ($l in @(Call Post "$se/settings/jellyfin/library/sync" $null $ek)) { Call Put "$se/settings/jellyfin/library/$($l.id)" @{ enabled = $true } $ek | Out-Null }
}
foreach ($a in @(@('radarr', 7878, $u.radarr, $rk, '/media/Movies', $keys.RADARR_KEY), @('sonarr', 8989, $u.sonarr, $sk, '/media/Shows', $keys.SONARR_KEY))) {
    if (Call Get "$se/settings/$($a[0])" $null $ek) { continue }
    $prof = @(Call Get "$($a[2])/api/v3/qualityprofile" $null $a[3])
    $pick = $prof | Where-Object { $_.name -in 'HD Bluray + WEB', 'WEB-1080p' } | Select-Object -First 1
    if (-not $pick) { $pick = $prof | Where-Object { $_.name -eq 'HD-1080p' } | Select-Object -First 1 }; if (-not $pick) { $pick = $prof[0] }
    $b = @{ name = $a[0]; hostname = $a[0]; port = $a[1]; apiKey = $a[5]; useSsl = $false; baseUrl = ''; activeProfileId = $pick.id; activeProfileName = $pick.name
        activeDirectory = $a[4]; is4k = $false; isDefault = $true; externalUrl = ''; syncEnabled = $true; preventSearch = $false; tagRequests = $false; tags = @() }
    if ($a[0] -eq 'radarr') { $b.minimumAvailability = 'released' } else { $b += @{ enableSeasonFolders = $true; seriesType = 'standard'; animeSeriesType = 'anime'; animeTags = @() } }
    Call Post "$se/settings/$($a[0])" $b $ek | Out-Null
}
if (-not (Call Get "$se/settings/public").initialized) { Call Post "$se/settings/initialize" @{} $ek | Out-Null }
# everyone else in Jellyfin may request too (you approve theirs in Seerr)
$have = @((Call Get "$se/user?take=500" $null $ek).results | ForEach-Object { "$($_.jellyfinUserId)".Replace('-', '') })
$add = @(Call Get "$se/settings/jellyfin/users" $null $ek | Where-Object { $have -notcontains "$($_.id)".Replace('-', '') } | ForEach-Object { $_.id })
if ($add.Count) { Call Post "$se/user/import-from-jellyfin" @{ jellyfinUserIds = $add } $ek | Out-Null }
Good 'Seerr is connected to Jellyfin, Radarr and Sonarr'

# ---- 6. the plugin
Step '6 of 8  Jellyfin Enhanced plugin'
function Plugin { Call Get "$Jellyfin/Plugins" $null $jf | Where-Object { $_.Name -eq 'Jellyfin Enhanced' } | Select-Object -First 1 }
$plugin = Plugin
if (-not $plugin) {
    $url = 'https://raw.githubusercontent.com/n00bcodr/jellyfin-plugins/main/manifest.json'
    $repos = @(Call Get "$Jellyfin/Repositories" $null $jf)
    if (-not ($repos | Where-Object { $_.Url -match 'n00bcodr' })) { Call Post "$Jellyfin/Repositories" (@($repos) + @{ Name = 'n00bcodr Plugins'; Url = $url; Enabled = $true }) $jf | Out-Null }
    Call Post "$Jellyfin/Packages/Installed/$([uri]::EscapeDataString('Jellyfin Enhanced'))" $null $jf | Out-Null
    Wait-For 'The Jellyfin Enhanced plugin' { Plugin } 120
    $plugin = Plugin
}
if ($plugin.Status -ne 'Active') {
    Write-Host '  Restarting Jellyfin...'
    try { Call Post "$Jellyfin/System/Restart" $null $jf | Out-Null } catch {}
    Start-Sleep 4
    try { Wait-For 'Jellyfin' { (Plugin).Status -eq 'Active' } 120 } catch { Stop-Setup 'Jellyfin did not come back by itself. Start it (Start menu > Jellyfin), then run this again.' }
    $plugin = Plugin
}
$cfg = Call Get "$Jellyfin/Plugins/$($plugin.Id)/Configuration" $null $jf
$cfg | Add-Member -Force NoteProperty JellyseerrEnabled $true
$cfg | Add-Member -Force NoteProperty JellyseerrUrls $u.seerr
$cfg | Add-Member -Force NoteProperty JellyseerrApiKey $keys.SEERR_KEY
# (the "Downloading 45%" on a request)
if (-not $cfg.RadarrUrl -and (-not $cfg.RadarrInstances -or $cfg.RadarrInstances -eq '[]')) { $cfg | Add-Member -Force NoteProperty RadarrUrl $u.radarr; $cfg | Add-Member -Force NoteProperty RadarrApiKey $keys.RADARR_KEY }
if (-not $cfg.SonarrUrl -and (-not $cfg.SonarrInstances -or $cfg.SonarrInstances -eq '[]')) { $cfg | Add-Member -Force NoteProperty SonarrUrl $u.sonarr; $cfg | Add-Member -Force NoteProperty SonarrApiKey $keys.SONARR_KEY }
Call Post "$Jellyfin/Plugins/$($plugin.Id)/Configuration" $cfg $jf | Out-Null
$r = Call Get "$Jellyfin/JellyfinEnhanced/jellyseerr/discover/movies?page=1" $null $jf
if (-not $r.results) { throw 'Discover does not show anything yet.' }
Good "Discover works ($(@($r.results).Count) films on its first page)"
Wait-For 'The helper' { (Call Get "$($u.helper)/health").ok } 40
Good 'The Cancel button works'

# ---- 7. stuck downloads and subtitles
Step '7 of 8  Cleanuparr (stuck downloads) and Bazarr (subtitles)'
$ca = "$($u.cleanuparr)/api"; $cl = @{ username = 'admin'; password = $keys.CLEANUPARR_PASSWORD }
if (-not (Call Get "$ca/auth/status").setupCompleted) {
    try { Call Post "$ca/auth/setup/account" $cl | Out-Null } catch { if ("$_" -notmatch 'exist|already|409') { throw } }
    Call Post "$ca/auth/setup/complete" | Out-Null
}
$ck = @{ Authorization = "Bearer $((Call Post "$ca/auth/login" $cl).tokens.accessToken)" }
foreach ($a in @(@('radarr', 'Radarr', 'http://radarr:7878', $keys.RADARR_KEY, $u.radarr, $rk), @('sonarr', 'Sonarr', 'http://sonarr:8989', $keys.SONARR_KEY, $u.sonarr, $sk))) {
    if ((Call Get "$ca/configuration/$($a[0])" $null $ck).instances.Count) { continue }
    $ver = [int]("$((Call Get "$($a[4])/api/v3/system/status" $null $a[5]).version)".Split('.')[0])
    Call Post "$ca/configuration/$($a[0])/instances" @{ enabled = $true; name = $a[1]; url = $a[2]; apiKey = $a[3]; version = $ver } $ck | Out-Null
}
if (-not (Call Get "$ca/configuration/download_client" $null $ck).clients.Count) {
    Call Post "$ca/configuration/download_client" @{ enabled = $true; name = 'qBittorrent'; typeName = 'qBittorrent'; host = "http://qbittorrent:$($port.qbit)"; username = 'admin'; password = $keys.QBIT_PASSWORD } $ck | Out-Null
}
if (-not @(Call Get "$ca/queue-rules/stall" $null $ck).Count) {
    # looks every 5 minutes: 12 times without progress = an hour
    Call Post "$ca/queue-rules/stall" @{ name = 'Stalled downloads'; enabled = $true; maxStrikes = 12; privacyType = 'Public'; minCompletionPercentage = 0; maxCompletionPercentage = 100; resetStrikesOnProgress = $true } $ck | Out-Null
    $qc = Call Get "$ca/configuration/queue_cleaner" $null $ck
    $qc.enabled = $true; $qc.downloadingMetadataMaxStrikes = 12; $qc.failedImport.maxStrikes = 12; $qc.failedImport.patternMode = 'Exclude'
    Call Put "$ca/configuration/queue_cleaner" $qc $ck | Out-Null
}
Good 'Cleanuparr removes downloads that are stuck for an hour, and searches again'
$bkey = [regex]::Match((Compose exec -T bazarr cat /config/config/config.yaml | Out-String), '(?ms)^auth:.*?^\s+apikey:\s*[''"]?(\w+)').Groups[1].Value
if (-not $bkey) { throw 'Bazarr has no API key yet.' }
$bh = @{ 'X-API-KEY' = $bkey }; $ba = "$($u.bazarr)/api"
if (-not (Call Get "$ba/system/settings" $null $bh).general.use_radarr) {
    $prof = '[{"profileId":1,"name":"English","cutoff":null,"items":[{"id":1,"language":"en","audio_exclude":"False","audio_only_include":"False","hi":"False","forced":"False"}],"mustContain":[],"mustNotContain":[],"originalFormat":0,"tag":null}]'
    $form = @{ 'languages-enabled' = 'en'; 'languages-profiles' = $prof
        'settings-general-serie_default_enabled' = 'true'; 'settings-general-serie_default_profile' = '1'; 'settings-general-movie_default_enabled' = 'true'; 'settings-general-movie_default_profile' = '1'
        'settings-general-use_radarr' = 'true'; 'settings-radarr-ip' = 'radarr'; 'settings-radarr-port' = '7878'; 'settings-radarr-apikey' = $keys.RADARR_KEY
        'settings-general-use_sonarr' = 'true'; 'settings-sonarr-ip' = 'sonarr'; 'settings-sonarr-port' = '8989'; 'settings-sonarr-apikey' = $keys.SONARR_KEY }
    Invoke-WebRequest "$ba/system/settings" -Method Post -Headers $bh -Body $form -UseBasicParsing -TimeoutSec 120 | Out-Null
    if (-not (Call Get "$ba/system/settings" $null $bh).general.use_radarr) { throw 'Bazarr did not keep its settings.' }
}
Good 'Bazarr is connected to Radarr and Sonarr'

# ---- 8. the browser version, and the list of logins
Step '8 of 8  IvanaFin in the browser, and your list of logins'
if (-not $NoWeb) {
    Invoke-WebRequest 'https://raw.githubusercontent.com/CHAD2BAD/IvanaFin-TV/main/web/install.ps1' -OutFile "$Folder\web-install.ps1" -UseBasicParsing
    $env:JELLYFIN_API_KEY = $login.AccessToken
    $shell = (Get-Process -Id $PID).Path
    $out = & $shell -NoProfile -ExecutionPolicy Bypass -File "$Folder\web-install.ps1" -Server $Jellyfin -Restart
    $code = $LASTEXITCODE; $env:JELLYFIN_API_KEY = $null
    if ($code) { Write-Host "  --  The browser version is not installed: $($out | Select-Object -Last 1)" -ForegroundColor Yellow }
    else { Good 'IvanaFin in the browser' }
}
$ip = Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' } | Select-Object -First 1
$ip = if ($ip) { @($ip.IPv4Address)[0].IPAddress } else { "(this PC's IP address)" }
@"
IVANAFIN - LOGINS AND KEYS                    Keep this file private: don't send it to anyone.

FOR THE TV AND YOUR PHONE
  Server address on the TV      $ip
  Jellyfin on your phone        http://${ip}:$jfPort
  Name                          $User
  Password                      the one you made up for Jellyfin (it is not saved here)

ON THIS PC (these addresses only open on this PC)
  Jellyfin      $Jellyfin     your Jellyfin name and password
  Seerr         $($u.seerr)     sign in with "Jellyfin": the same name and password
  Prowlarr      $($u.prowlarr)     no login
  Radarr        $($u.radarr)     no login
  Sonarr        $($u.sonarr)     no login
  Bazarr        $($u.bazarr)     no login
  qBittorrent   $($u.qbit)     name: admin   password: $($keys.QBIT_PASSWORD)
  Cleanuparr    $($u.cleanuparr)    name: admin   password: $($keys.CLEANUPARR_PASSWORD)

API KEYS (already filled in everywhere: only needed if you connect something yourself)
  Jellyfin      $jfKey
  Seerr         $($keys.SEERR_KEY)
  Radarr        $($keys.RADARR_KEY)
  Sonarr        $($keys.SONARR_KEY)
  Prowlarr      $($keys.PROWLARR_KEY)
  Bazarr        $bkey

ADDRESSES THE PROGRAMS USE FOR EACH OTHER
  Radarr  http://radarr:7878          Sonarr  http://sonarr:8989        Prowlarr  http://prowlarr:9696
  Seerr   http://seerr:5055           qBittorrent  http://qbittorrent:$($port.qbit)
  FlareSolverr  http://flaresolverr:8191/       Jellyfin  http://host.docker.internal:$jfPort

FOLDERS
  $Media\Movies    $Media\Shows    $Media\Downloads     (the programs call $Media "/media")
"@ | Set-Content $LoginsFile -Encoding UTF8
Good "Your logins and keys are in: $LoginsFile"

Write-Host "`nALL DONE" -ForegroundColor Green
Write-Host "The server address for your TV is:  $ip"
Write-Host "Left for you: add your indexers in Prowlarr ($($u.prowlarr)), and a subtitle account in Bazarr ($($u.bazarr))."
