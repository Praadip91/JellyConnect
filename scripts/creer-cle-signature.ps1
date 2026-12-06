# Crée la clé de signature de Jellyconnect (une seule fois) et la déclare à Gradle.
#
# - La clé est créée HORS du projet : %USERPROFILE%\.jellyconnect\jellyconnect-release.jks
# - Le mot de passe est enregistré dans %USERPROFILE%\.gradle\gradle.properties (hors du projet),
#   que Gradle lit à chaque construction de l'APK.
# - Une clé existante n'est jamais remplacée : la perdre empêcherait toute mise à jour de l'application.
#
# Utilisation (PowerShell) :  powershell -ExecutionPolicy Bypass -File scripts\creer-cle-signature.ps1

$ErrorActionPreference = 'Stop'

$keyDir = Join-Path $env:USERPROFILE '.jellyconnect'
$keyFile = Join-Path $keyDir 'jellyconnect-release.jks'
$gradleDir = Join-Path $env:USERPROFILE '.gradle'
$gradleProps = Join-Path $gradleDir 'gradle.properties'
$alias = 'jellyconnect'

if (Test-Path $keyFile) {
  Write-Host "Une clé existe déjà : $keyFile" -ForegroundColor Yellow
  Write-Host 'Elle n''est pas remplacée. Rien à faire.'
  exit 0
}
if ((Test-Path $gradleProps) -and (Select-String -Path $gradleProps -Pattern '^JELLYCONNECT_STORE_FILE=' -Quiet)) {
  Write-Host "$gradleProps déclare déjà une clé Jellyconnect, mais le fichier de clé est introuvable." -ForegroundColor Red
  Write-Host 'Restaurez la clé depuis votre sauvegarde (voir docs\MISE-A-JOUR.md) au lieu d''en créer une nouvelle.'
  exit 1
}

# keytool : JDK de JAVA_HOME, sinon celui d'Android Studio.
$keytool = $null
if ($env:JAVA_HOME) {
  $candidate = Join-Path $env:JAVA_HOME 'bin\keytool.exe'
  if (Test-Path $candidate) { $keytool = $candidate }
}
if (-not $keytool) {
  $candidate = 'C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe'
  if (Test-Path $candidate) { $keytool = $candidate }
}
if (-not $keytool) {
  Write-Host 'keytool introuvable : installez le JDK 17 ou Android Studio.' -ForegroundColor Red
  exit 1
}

function Read-Plain([string]$prompt) {
  $secure = Read-Host -AsSecureString $prompt
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
}

Write-Host 'Choisissez le mot de passe de la clé (8 caractères minimum, sans accent).'
Write-Host 'Notez-le dans un gestionnaire de mots de passe : il sera demandé si vous restaurez la clé.'
while ($true) {
  $p1 = Read-Plain 'Mot de passe'
  $p2 = Read-Plain 'Confirmation'
  if ($p1 -ne $p2) { Write-Host 'Les deux saisies diffèrent.' -ForegroundColor Yellow; continue }
  if ($p1.Length -lt 8) { Write-Host '8 caractères minimum.' -ForegroundColor Yellow; continue }
  if ($p1 -notmatch '^[\x21-\x7E]+$') { Write-Host 'Caractères ASCII visibles uniquement (pas d''accent ni d''espace).' -ForegroundColor Yellow; continue }
  break
}

New-Item -ItemType Directory -Force -Path $keyDir | Out-Null

# Mot de passe transmis par variable d'environnement (absent de la ligne de commande).
$env:JC_KEY_PASS = $p1
try {
  & $keytool -genkeypair -storetype PKCS12 -keystore $keyFile -alias $alias `
    -keyalg RSA -keysize 4096 -validity 10000 `
    -dname 'CN=Jellyconnect, O=Jellyconnect, C=FR' `
    -storepass:env JC_KEY_PASS -keypass:env JC_KEY_PASS
  if ($LASTEXITCODE -ne 0) { throw "keytool a échoué (code $LASTEXITCODE)." }
} finally {
  Remove-Item Env:\JC_KEY_PASS -ErrorAction SilentlyContinue
}

# Déclaration à Gradle (ajout en fin de fichier ; le reste du fichier n'est pas modifié).
New-Item -ItemType Directory -Force -Path $gradleDir | Out-Null
$escaped = $p1.Replace('\', '\\')
$storePath = $keyFile.Replace('\', '/')
$lines = @(
  '',
  '# Jellyconnect : signature de l''APK (creee par scripts\creer-cle-signature.ps1)',
  "JELLYCONNECT_STORE_FILE=$storePath",
  "JELLYCONNECT_STORE_PASSWORD=$escaped",
  "JELLYCONNECT_KEY_ALIAS=$alias",
  "JELLYCONNECT_KEY_PASSWORD=$escaped"
)
Add-Content -Path $gradleProps -Value $lines -Encoding Ascii

Write-Host ''
Write-Host "Clé créée : $keyFile" -ForegroundColor Green
Write-Host "Déclarée dans : $gradleProps"
Write-Host ''
Write-Host 'IMPORTANT : sauvegardez dès maintenant ce fichier de clé (clé USB, cloud personnel) avec son mot de passe.' -ForegroundColor Yellow
Write-Host 'Sans lui, aucune mise à jour de Jellyconnect ne pourra être installée par-dessus la version actuelle.'
