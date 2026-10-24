param(
    [ValidateSet('turbo', 'small', 'medium')][string]$Modelo = 'turbo',
    [ValidateSet('cpu', 'cuda')][string]$Dispositivo = 'cpu',
    [switch]$Instalar,
    [switch]$DescargarModelo,
    [ValidateRange(1024, 65535)][int]$Puerto = 8000
)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false
$Raiz = Split-Path -Parent $PSScriptRoot
$Python = Join-Path $Raiz '.venv-stt\Scripts\python.exe'
$Servidor = Join-Path $Raiz 'tools\stt\server.py'

if ($Instalar) {
    if (-not (Test-Path -LiteralPath $Python -PathType Leaf)) {
        & py -3.12 -m venv (Join-Path $Raiz '.venv-stt')
        if ($LASTEXITCODE -ne 0) { throw 'Se requiere Python 3.12 de 64 bits y su lanzador py.' }
    }
    & $Python -m pip install -r (Join-Path $Raiz 'tools\stt\requirements.txt')
    if ($LASTEXITCODE -ne 0) { throw 'No se pudieron instalar las dependencias de transcripción.' }
}
if (-not (Test-Path -LiteralPath $Python -PathType Leaf)) {
    throw 'Ejecuta este mismo archivo con -Instalar para preparar el entorno de Python.'
}
if ($DescargarModelo) {
    & $Python $Servidor --model $Modelo --download
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo completar la descarga del modelo.' }
}

Write-Host "Transcripción $Modelo en $Dispositivo. Ctrl+C detiene el servidor."
if ($Dispositivo -eq 'cuda') {
    Write-Host 'CUDA requiere cuBLAS de CUDA 12 y cuDNN 9 para CUDA 12 en PATH; el script no instala controladores.'
}
& $Python $Servidor --model $Modelo --device $Dispositivo --port $Puerto
if ($LASTEXITCODE -ne 0) { throw 'El servidor se detuvo con error. Conserva la salida para diagnosticarlo.' }
