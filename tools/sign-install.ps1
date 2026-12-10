# Sign the IvanaFin Samsung build with the Apps2Samsung certificate and install it on the TV - no
# Apps2Samsung clicking (user 2026-11-23: "can you just do the installing of the app for me").
#   powershell -ExecutionPolicy Bypass -File sign-install.ps1 [-Stage <folder>] [-Tv <TV address>] [-NoInstall]
# Stage = the unpacked app (default ..\build\samsung, made by build.ps1).
# Writes IvanaFin-signed.wgt next to the build folder, with author-signature.xml + signature1.xml (W3C widget signing as
# the Tizen SDK does it: SHA-256 file digests, exc-c14n SignedInfo, RSA-SHA256), then pushes it with sdb and
# installs it over the current app (same certificate = the saved sign-in is kept).
param(
  [string]$Stage = (Join-Path $PSScriptRoot '..\build\samsung'),
  [string]$Tv = '',
  [string]$AppId = 'IvanaFinTZ.IvanaFin',
  [string]$CertDir = (Join-Path $env:APPDATA 'Apps2Samsung\Certificate\Jelly2Sams - Public'),
  [switch]$NoInstall
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$Stage = (Resolve-Path $Stage).Path
$pw = (Get-Content (Join-Path $CertDir 'password.txt') -Raw).Trim()
$DS = 'http://www.w3.org/2000/09/xmldsig#'

function Get-Chain([string]$p12) {
  $col = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2Collection
  $col.Import((Join-Path $CertDir $p12), $pw, [System.Security.Cryptography.X509Certificates.X509KeyStorageFlags]'Exportable,EphemeralKeySet')
  $leaf = $col | Where-Object { $_.HasPrivateKey } | Select-Object -First 1
  $cas = $col | Where-Object { -not $_.HasPrivateKey }
  @{ leaf = $leaf; certs = @($leaf) + @($cas) }
}
function Get-Digest([byte[]]$bytes) { [Convert]::ToBase64String([System.Security.Cryptography.SHA256]::Create().ComputeHash($bytes)) }
function Get-Canonical([string]$xml, [bool]$exclusive) {
  $d = New-Object System.Xml.XmlDocument; $d.PreserveWhitespace = $true; $d.LoadXml($xml)
  $t = if ($exclusive) { New-Object System.Security.Cryptography.Xml.XmlDsigExcC14NTransform } else { New-Object System.Security.Cryptography.Xml.XmlDsigC14NTransform }
  $t.LoadInput($d)
  $ms = [IO.MemoryStream]$t.GetOutput([IO.Stream]); $ms.ToArray()
}
# (the TV's decoder needs base64 in lines - one long line = "Invalid format of certificate")
function Wrap-B64([string]$b) { ([regex]::Matches($b, '.{1,76}') | ForEach-Object { $_.Value }) -join "`n" }
function Escape-Uri([string]$rel) { ($rel -split '/' | ForEach-Object { [Uri]::EscapeDataString($_) }) -join '/' }

# every file of the app, '/' paths (the signatures themselves left out)
$files = Get-ChildItem $Stage -Recurse -File | ForEach-Object { $_.FullName.Substring($Stage.Length + 1).Replace('\', '/') } |
  Where-Object { $_ -ne 'author-signature.xml' -and $_ -notmatch '^signature\d+\.xml$' } | Sort-Object
$digest = @{}
foreach ($f in $files) { $digest[$f] = Get-Digest ([IO.File]::ReadAllBytes((Join-Path $Stage $f))) }

function New-Signature([string]$id, [string]$role, [string[]]$refs, $chain) {
  $obj = '<Object Id="prop"><SignatureProperties xmlns:dsp="http://www.w3.org/2009/xmldsig-properties">' +
    '<SignatureProperty Id="profile" Target="#' + $id + '"><dsp:Profile URI="http://www.w3.org/ns/widgets-digsig#profile"></dsp:Profile></SignatureProperty>' +
    '<SignatureProperty Id="role" Target="#' + $id + '"><dsp:Role URI="http://www.w3.org/ns/widgets-digsig#' + $role + '"></dsp:Role></SignatureProperty>' +
    '<SignatureProperty Id="identifier" Target="#' + $id + '"><dsp:Identifier></dsp:Identifier></SignatureProperty>' +
    '</SignatureProperties></Object>'
  # the Object as it reads inside <Signature xmlns=DS>: canonical form carries the inherited default namespace
  $propDigest = Get-Digest (Get-Canonical ($obj.Replace('<Object Id="prop">', '<Object xmlns="' + $DS + '" Id="prop">')) $false)
  $si = '<SignedInfo>' + "`n" +
    '<CanonicalizationMethod Algorithm="http://www.w3.org/2001/10/xml-exc-c14n#"></CanonicalizationMethod>' + "`n" +
    '<SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#rsa-sha256"></SignatureMethod>' + "`n"
  foreach ($r in $refs) {
    $si += '<Reference URI="' + [Security.SecurityElement]::Escape((Escape-Uri $r)) + '">' + "`n" +
      '<DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"></DigestMethod>' + "`n" +
      '<DigestValue>' + $digest[$r] + '</DigestValue>' + "`n" + '</Reference>' + "`n"
  }
  $si += '<Reference URI="#prop">' + "`n" + '<Transforms>' + "`n" + '<Transform Algorithm="http://www.w3.org/2006/12/xml-c14n11"></Transform>' + "`n" + '</Transforms>' + "`n" +
    '<DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"></DigestMethod>' + "`n" +
    '<DigestValue>' + $propDigest + '</DigestValue>' + "`n" + '</Reference>' + "`n" + '</SignedInfo>'
  $siCanon = Get-Canonical ($si.Replace('<SignedInfo>', '<SignedInfo xmlns="' + $DS + '">')) $true
  $rsa = [System.Security.Cryptography.X509Certificates.RSACertificateExtensions]::GetRSAPrivateKey($chain.leaf)
  $sig = Wrap-B64 ([Convert]::ToBase64String($rsa.SignData($siCanon, [System.Security.Cryptography.HashAlgorithmName]::SHA256, [System.Security.Cryptography.RSASignaturePadding]::Pkcs1)))
  $ki = ($chain.certs | ForEach-Object { '<X509Certificate>' + "`n" + (Wrap-B64 ([Convert]::ToBase64String($_.RawData))) + "`n" + '</X509Certificate>' }) -join "`n"
  '<Signature xmlns="' + $DS + '" Id="' + $id + '">' + "`n" + $si + "`n" + '<SignatureValue>' + "`n" + $sig + "`n" + '</SignatureValue>' + "`n" +
    '<KeyInfo>' + "`n" + '<X509Data>' + "`n" + $ki + "`n" + '</X509Data>' + "`n" + '</KeyInfo>' + "`n" + $obj + "`n" + '</Signature>'
}

$utf8 = New-Object System.Text.UTF8Encoding($false)
$author = New-Signature 'AuthorSignature' 'role-author' $files (Get-Chain 'author.p12')
[IO.File]::WriteAllText((Join-Path $Stage 'author-signature.xml'), $author, $utf8)
$digest['author-signature.xml'] = Get-Digest ([IO.File]::ReadAllBytes((Join-Path $Stage 'author-signature.xml')))
$dist = New-Signature 'DistributorSignature' 'role-distributor' (@('author-signature.xml') + $files) (Get-Chain 'distributor.p12')
[IO.File]::WriteAllText((Join-Path $Stage 'signature1.xml'), $dist, $utf8)

# pack ('/' entry names - Tizen rejects '\')
$wgt = Join-Path (Split-Path (Split-Path $Stage)) 'IvanaFin-signed.wgt'
if (Test-Path $wgt) { Remove-Item $wgt -Force }
$zip = [IO.Compression.ZipFile]::Open($wgt, 'Create')
try {
  Get-ChildItem $Stage -Recurse -File | ForEach-Object {
    [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $_.FullName, $_.FullName.Substring($Stage.Length + 1).Replace('\', '/'), 'Optimal')
  }
} finally { $zip.Dispose() }
"Signed: $wgt ({0:N1} MB, {1} files)" -f ((Get-Item $wgt).Length / 1MB), ($files.Count + 2)
if ($NoInstall) { return }

$sdb = 'C:\tizen-studio\tools\sdb.exe'
$dev = "$($Tv):26101"
& $sdb connect $Tv | Out-Null
$remote = '/home/owner/share/tmp/sdk_tools/tmp/IvanaFinApp.wgt'
& $sdb -s $dev push $wgt $remote
$out = & $sdb -s $dev shell 0 vd_appinstall $AppId $remote 2>&1
$out | Select-Object -Last 6
& $sdb -s $dev shell rm -f $remote | Out-Null
$all = $out -join "`n"
if ($all -notmatch 'install failed' -and $all -match 'install completed|installing\[100\]') { "Installed on $Tv" } else { throw 'Install FAILED (see above)' }
