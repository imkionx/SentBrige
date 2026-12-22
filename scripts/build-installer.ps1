param([switch]$Test)
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    node scripts/build.mjs --check
    if ($LASTEXITCODE -ne 0) { throw 'Build the userscript first.' }
    $version = (Get-Content package.json -Raw -Encoding UTF8 | ConvertFrom-Json).version
    if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Invalid version.' }
    $compiler = Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
    if (!(Test-Path -LiteralPath $compiler)) {
        $compiler = Join-Path $env:SystemRoot 'Microsoft.NET\Framework\v4.0.30319\csc.exe'
    }
    New-Item -ItemType Directory -Path .work/setup,releases -Force | Out-Null
    $common = @('/nologo','/utf8output','/codepage:65001','/optimize+','/platform:anycpu','/r:System.Drawing.dll','/r:System.Windows.Forms.dll')
    & $compiler @common /target:exe /out:.work\setup\icon.exe installer\Design.cs scripts\Icon.cs
    if ($LASTEXITCODE -ne 0) { throw 'Icon build failed.' }
    & .\.work\setup\icon.exe .work\setup\SentBrige.ico
    if ($LASTEXITCODE -ne 0) { throw 'Icon generation failed.' }
    @"
using System.Reflection;
[assembly: AssemblyTitle("SentBrige Setup")]
[assembly: AssemblyProduct("SentBrige")]
[assembly: AssemblyVersion("$version.0")]
[assembly: AssemblyFileVersion("$version.0")]
[assembly: AssemblyInformationalVersion("$version")]
namespace SentBrige { static class Build { internal const string Version = "$version"; } }
"@ | Set-Content -LiteralPath .work\setup\Version.cs -Encoding UTF8
    $out = "releases\SentBrige-Setup-$version.exe"
    $wpf = Join-Path (Split-Path -Parent $compiler) 'WPF'
    $common += @("/r:$wpf\UIAutomationClient.dll","/r:$wpf\UIAutomationTypes.dll","/r:$wpf\WindowsBase.dll")
    $sources = @('/win32manifest:installer\app.manifest','/win32icon:.work\setup\SentBrige.ico',
        '/resource:dist\SentBrige.user.js,SentBrige.user.js','/resource:installer\check.html,check.html',
        '/resource:installer\permissions.html,permissions.html','installer\PermissionNavigation.cs',
        '.work\setup\Version.cs','installer\Browser.cs','installer\LocalPackage.cs','installer\Design.cs','installer\SetupForm.cs')
    & $compiler @common /target:winexe "/out:$out" @sources
    if ($LASTEXITCODE -ne 0) { throw 'Installer compilation failed.' }
    Get-FileHash -Algorithm SHA256 -LiteralPath $out
    if ($Test) {
        & $compiler @common /target:exe /main:SentBrige.InstallerTests /out:.work\setup\InstallerTests.exe @sources tests\InstallerTests.cs
        if ($LASTEXITCODE -ne 0) { throw 'Installer test build failed.' }
        & .\.work\setup\InstallerTests.exe $out
        if ($LASTEXITCODE -ne 0) { throw 'Installer test failed.' }
    }
} finally {
    Pop-Location
}
