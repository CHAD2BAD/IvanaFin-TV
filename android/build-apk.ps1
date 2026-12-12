# Called by ..\build.ps1 -Only android: puts the app (build\android) into the APKs, builds and installs them.
param([string]$Stage, [string]$Version, [string]$Tv, [switch]$NoInstall, [switch]$Replace, [switch]$Public)
$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
$jdk = "$env:USERPROFILE\dev\tools\jdk-21"
if (Test-Path $jdk) { $env:JAVA_HOME = $jdk }
if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk" }
$www = Join-Path $here 'app\src\main\assets\www'
if (Test-Path $www) { Remove-Item $www -Recurse -Force }
New-Item -ItemType Directory -Force $www | Out-Null
Copy-Item (Join-Path $Stage '*') $www -Recurse
# a higher number than any older build (the old Android app was at 2181)
$code = 3000 + [int](git -C $here rev-list --count HEAD)
if ($Public) { $Replace = $true; $NoInstall = $true }
$test = if ($Replace) { 'false' } else { 'true' }
$more = @("-PivfPublic=$("$Public".ToLower())")
if ($env:IVF_UPDATES) { $more += "-PivfUpdates=$env:IVF_UPDATES" }  # (to test the update check against another address)
if ($env:IVF_CODE) { $code = [int]$env:IVF_CODE }
$out = Join-Path $here 'app\build\outputs\apk\release'
if (Test-Path $out) { Remove-Item $out -Recurse -Force }
Push-Location $here
try {
  & .\gradlew.bat --console=plain --no-daemon -q assembleRelease "-PivfVersion=$Version" "-PivfCode=$code" "-PivfTest=$test" @more
  if ($LASTEXITCODE) { throw 'the Android build failed' }
} finally { Pop-Location }
Get-ChildItem $out -Filter *.apk | ForEach-Object { '{0}  {1:N1} MB' -f $_.Name, ($_.Length / 1MB) }
if ($Public) {
  # the one file for the GitHub release (every processor type)
  Copy-Item (Join-Path $out 'app-universal-release.apk') (Join-Path $here '..\IvanaFin.apk') -Force
  "For the release: IvanaFin.apk, and this line in its notes:  <!-- android $code -->"
}
if ($NoInstall) { return }
if (-not $Tv) { throw 'which TV? give its address: -Tv <address>' }
$adb = Join-Path $env:ANDROID_HOME 'platform-tools\adb.exe'
if ($Tv -notlike 'emulator-*') { & $adb connect "${Tv}:5555" | Out-Null; $Tv = "${Tv}:5555" }
$abi = (& $adb -s $Tv shell getprop ro.product.cpu.abi).Trim()
& $adb -s $Tv install -r (Join-Path $out "app-$abi-release.apk")
if ($LASTEXITCODE) { throw 'install failed' }
"Installed on $Tv (version $Version, $code, $abi)"
