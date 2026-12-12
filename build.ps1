# IvanaFin - build the TV apps.
#   powershell -ExecutionPolicy Bypass -File build.ps1                  Samsung: build + sign + install on the TV
#   powershell -ExecutionPolicy Bypass -File build.ps1 -NoInstall       Samsung: build + sign only (IvanaFin-signed.wgt)
#   powershell -ExecutionPolicy Bypass -File build.ps1 -Unsigned        Samsung: IvanaFin.wgt, unsigned (Apps2Samsung signs
#                                                                       it when it installs it)
#   powershell -ExecutionPolicy Bypass -File build.ps1 -Only lg      LG: build build\lg + package IvanaFin.ipk
#                                                                       (needs Node + npm i -g @webos-tools/cli)
# The app's own code is in src\ (one file per screen in src\js, joined into app.js in the order below) and
# is the same for both TVs; what differs is in src\js\platform.js and the shells in samsung\ and lg\.
#   powershell -ExecutionPolicy Bypass -File build.ps1 -Only android -Tv <address>
#                                                                       Android TV / Fire TV: the test app "IvanaFin New", next to
#                                                                       the old one; -Replace = the real one; -NoInstall = only build;
#                                                                       -Public = IvanaFin.apk for the GitHub release
param([ValidateSet('samsung', 'lg', 'android')][string]$Only = 'samsung', [switch]$NoInstall, [switch]$Unsigned, [switch]$Replace, [switch]$Public, [string]$Tv = '')
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$stage = Join-Path $root "build\$Only"
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Force (Join-Path $stage 'fonts') | Out-Null
$v = ([xml](Get-Content (Join-Path $root 'samsung\config.xml') -Raw)).widget.version  # (one version for both TVs)

$order = 'util', 'platform', 'native', 'api', 'focus', 'ui', 'connect', 'home', 'library', 'film', 'sw', 'show', 'person', 'search', 'player', 'audio', 'music', 'music-pages', 'now-playing', 'discover', 'discover-title', 'settings', 'remote', 'syncplay', 'main'
$utf8 = New-Object System.Text.UTF8Encoding($false)
$js = New-Object System.Text.StringBuilder
foreach ($n in $order) {
  $f = Join-Path $root "src\js\$n.js"
  [void]$js.Append("// ---- $n.js ----`n").Append([IO.File]::ReadAllText($f)).Append("`n")
}
[IO.File]::WriteAllText((Join-Path $stage 'app.js'), $js.ToString().Replace("const APP_VERSION = '0.1.0';", "const APP_VERSION = '$v';"), $utf8)
$html = [IO.File]::ReadAllText((Join-Path $root 'src\index.html'))
if ($Only -eq 'android') { $html = $html.Replace('width=device-width,initial-scale=1', 'width=1920') }  # (laid out as on a Samsung TV)
if ($Only -ne 'samsung') { $html = $html -replace '<script src="\$WEBAPIS/webapis/webapis\.js"></script>\r?\n?', '' }  # (Samsung's own API)
[IO.File]::WriteAllText((Join-Path $stage 'index.html'), $html, $utf8)
Copy-Item (Join-Path $root 'src\css\app.css') $stage
Copy-Item (Join-Path $root 'src\data\sw-planets.js') $stage  # Star Wars extras, loaded when first needed (copy of jellyfin-web-custom/scripts/sw-planets.js)
Copy-Item (Join-Path $root 'src\fonts\*') (Join-Path $stage 'fonts')

if ($Only -eq 'android') {
  & (Join-Path $root 'android\build-apk.ps1') -Stage $stage -Version $v -Tv $Tv -NoInstall:$NoInstall -Replace:$Replace -Public:$Public
  return
}
if ($Only -eq 'lg') {
  $info = [IO.File]::ReadAllText((Join-Path $root 'lg\appinfo.json')) -replace '"version":\s*"[^"]*"', "`"version`": `"$v`""
  [IO.File]::WriteAllText((Join-Path $stage 'appinfo.json'), $info, $utf8)
  Copy-Item (Join-Path $root 'lg\icon.png'), (Join-Path $root 'lg\largeIcon.png') $stage
  "Built: $stage (version $v)"
  $out = Join-Path $root 'build\lg-out'
  if (Test-Path $out) { Remove-Item $out -Recurse -Force }
  & ares-package -n -o $out $stage
  if ($LASTEXITCODE -ne 0) { throw "ares-package failed ($LASTEXITCODE)" }
  $ipk = Get-ChildItem $out -Filter *.ipk | Select-Object -First 1
  Move-Item $ipk.FullName (Join-Path $root 'IvanaFin.ipk') -Force
  Remove-Item $out -Recurse -Force
  "Packaged: $(Join-Path $root 'IvanaFin.ipk')"
  return
}

Copy-Item (Join-Path $root 'samsung\config.xml') $stage
Copy-Item (Join-Path $root 'samsung\icon.png') $stage
"Built: $stage (version $v)"

if ($Unsigned) {
  # (a zip with '/' entry names - Tizen rejects '\')
  Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
  $wgt = Join-Path $root 'IvanaFin.wgt'
  if (Test-Path $wgt) { Remove-Item $wgt -Force }
  $zip = [IO.Compression.ZipFile]::Open($wgt, 'Create')
  try {
    Get-ChildItem $stage -Recurse -File | ForEach-Object {
      $name = $_.FullName.Substring($stage.Length + 1).Replace('\', '/')
      [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $_.FullName, $name, 'Optimal')
    }
  } finally { $zip.Dispose() }
  "Packaged: $wgt (unsigned)"
  return
}

if (-not $Tv) { $Tv = '' }
$sign = @{ Stage = $stage; Tv = $Tv }
if ($NoInstall) { $sign.NoInstall = $true }
& (Join-Path $root 'tools\sign-install.ps1') @sign
