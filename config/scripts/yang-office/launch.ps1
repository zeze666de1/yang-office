# Launch an explicitly migrated company in its own packaged desktop profile.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Exe,
    [Parameter(Mandatory)][string]$Profile,
    [switch]$Preflight
)
$ErrorActionPreference = 'Stop'

function Get-YangLocalItem([string]$Path) {
    if ($Path -notmatch '^[a-zA-Z]:[\\/]' -or $Path.Substring(2) -match '[:"]') {
        throw 'Use an absolute local path.'
    }
    $item = Get-Item -LiteralPath $Path -Force
    $parent = $item
    if (-not $item.PSIsContainer) { $parent = $item.Directory }
    while ($null -ne $parent) {
        if ($parent.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Redirected path.' }
        $parent = $parent.Parent
    }
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Redirected file.' }
    return $item
}

$app = Get-YangLocalItem $Exe
if ($app.Name -ne 'Yang Office.exe' -or $app.VersionInfo.ProductName -ne 'Yang Office' -or
    $app.VersionInfo.CompanyName -ne 'Yang Group') {
    throw 'Expected the packaged Yang Office application.'
}
$company = Get-YangLocalItem $Profile
if (-not $company.PSIsContainer -or -not $company.Parent) { throw 'Invalid profile directory.' }
if (($company.FullName + '\') -match ('^' + [regex]::Escape($env:USERPROFILE) + '\\\.orca-[a-f0-9]{8}\\')) {
    throw 'Upstream machine profile.'
}
$protected = @('Orca', 'orca-dev', 'orca-dev-wt') | ForEach-Object { Join-Path $env:APPDATA $_ }
$protected += Join-Path $env:USERPROFILE '.orca'
foreach ($dir in $protected) {
    if (($company.FullName + '\').StartsWith($dir + '\', [StringComparison]::OrdinalIgnoreCase)) {
        throw 'Use a separate migrated profile.'
    }
}
foreach ($file in 'orca-profile-index.json', 'yang-office-import\receipt.json', 'yang-office-import\directory.json') {
    $entry = Get-YangLocalItem (Join-Path $company.FullName $file)
    if ($entry.PSIsContainer) { throw 'Invalid profile file.' }
}
$argument = '--user-data-dir="' + $company.FullName + '"'
if ($Preflight) {
    # Several RC builds share the same numeric Windows product version.
    $metadata = Get-YangLocalItem (Join-Path $app.DirectoryName 'resources\app.asar.unpacked\out\package.json')
    $build = Get-Content -LiteralPath $metadata.FullName -Raw -Encoding UTF8 | ConvertFrom-Json
    $numeric = $app.VersionInfo.ProductVersion -replace '^(\d+\.\d+\.\d+)\.\d+$', '$1'
    if ($build.name -cne 'orca-compiled-output' -or $build.version -isnot [string] -or
        $build.version -cnotmatch '^(\d+\.\d+\.\d+)(?:-rc\.[1-9]\d*)?\z' -or $Matches[1] -ne $numeric) {
        throw 'Packaged version mismatch.'
    }
    return [pscustomobject]@{ Product = $app.VersionInfo.ProductName; Version = $app.VersionInfo.ProductVersion
        AppVersion = $build.version; Commit = $build.commit
        Argument = $argument; Started = $false }
}
if (Get-Process -Name 'Yang Office' -ErrorAction SilentlyContinue) {
    throw 'Quit Yang Office before opening a different profile.'
}
Start-Process -FilePath $app.FullName -WorkingDirectory $app.DirectoryName -ArgumentList $argument -WindowStyle Hidden -PassThru
