param([Parameter(Mandatory = $true)][string]$Build)
$ErrorActionPreference = 'Stop'
$compiler = Join-Path ${env:ProgramFiles(x86)} 'Inno Setup 6\ISCC.exe'
if (-not (Test-Path -LiteralPath $compiler)) {
    $compiler = (Get-Command ISCC.exe).Source
}
$Build = [IO.Path]::GetFullPath($Build)
$project = Join-Path $PSScriptRoot 'OrbeVivo.csproj'
$installer = Join-Path $PSScriptRoot 'OrbeVivo.iss'
dotnet publish $project --configuration Release --runtime win-x64 --no-self-contained --artifacts-path "$Build\artifacts" --output "$Build\desktop"
if ($LASTEXITCODE -ne 0) { throw 'Falha ao compilar a janela do Orbe Vivo.' }
& $compiler /Qp "/DBuild=$Build" $installer
if ($LASTEXITCODE -ne 0) { throw 'Falha ao compilar o instalador.' }
