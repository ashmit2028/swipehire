param([string]$BundlePath = 'dist/swipehire-aws-preview.zip')

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$output = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($BundlePath)
if (Test-Path -LiteralPath $output) { throw "Bundle path already exists: $output" }
$staging = Join-Path ([IO.Path]::GetTempPath()) ('swipehire-preview-' + [guid]::NewGuid())
[IO.Directory]::CreateDirectory($staging) | Out-Null
try {
    Push-Location $root
    try {
        npm run build:demo
        if ($LASTEXITCODE -ne 0) { throw 'SwipeHire demo build failed.' }
    } finally {
        Pop-Location
    }
    Copy-Item -LiteralPath (Join-Path $root 'dist/swipehire-demo.html') -Destination (Join-Path $staging 'index.html')
    @'
FROM nginx:1.28-alpine
COPY index.html /usr/share/nginx/html/index.html
EXPOSE 80
'@ | Set-Content -LiteralPath (Join-Path $staging 'Dockerfile') -Encoding ascii
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::CreateFromDirectory($staging, $output)
    Get-Item -LiteralPath $output
} finally {
    $stagingItem = Get-Item -LiteralPath $staging -Force
    if ($stagingItem.FullName -eq [IO.Path]::GetFullPath($staging) -and
        -not ($stagingItem.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        Remove-Item -LiteralPath $staging -Recurse -Force
    }
}
