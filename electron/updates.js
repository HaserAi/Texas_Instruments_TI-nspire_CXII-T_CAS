'use strict';
// Neue Version auf GitHub finden. Die Antwort nennt den passenden Installer samt SHA-256-Prüfsumme,
// damit die App ihn selbst laden und prüfen kann (siehe updater.js).

const REPOSITORY = 'HaserAi/Texas_Instruments_TI-nspire_CXII-T_CAS';
const RELEASES = `https://github.com/${REPOSITORY}/releases`;
const LATEST = `https://api.github.com/repos/${REPOSITORY}/releases/latest`;
const STEMS = ['Cal-Nspire', 'Nspire-Datei-Manager'];

function versionParts(version){
  const match = typeof version === 'string' && /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version);
  const parts = match && match.slice(1).map(Number);
  if (!parts || !parts.every(Number.isSafeInteger)) throw new Error('Ungültige Versionsnummer.');
  return parts;
}

// Aus dem Release-Text nur den Abschnitt „Neu in …“ zeigen, ohne Markdown-Zeichen
function releaseNotes(body){
  if (typeof body !== 'string') return '';
  const m = /^##\s*Neu[^\n]*\n([\s\S]*?)(?=^##\s|(?![\s\S]))/m.exec(body.replace(/\r/g, ''));
  if (!m) return '';
  const text = m[1].replace(/\*\*|`/g, '').replace(/^\s*[-*]\s+/gm, '• ').replace(/\n{3,}/g, '\n\n').trim();
  return text.length > 700 ? text.slice(0, 700).replace(/\s+\S*$/, '') + ' …' : text;
}

async function findUpdate(installed, request, platform = process.platform, arch = process.arch){
  const response = await request(LATEST, {
    headers: { Accept: 'application/vnd.github+json' },
    redirect: 'error',
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw new Error(`GitHub HTTP ${response.status}`);

  const release = await response.json();
  if (!release || release.draft || release.prerelease) throw new Error('Keine stabile Version gefunden.');
  const latest = versionParts(release.tag_name);
  const current = versionParts(installed);
  const different = latest.findIndex((part, i) => part !== current[i]);
  if (different < 0 || latest[different] < current[different]) return null;

  const version = latest.join('.');
  let suffix;
  if (platform === 'win32' && arch === 'x64') suffix = 'win-x64.exe';
  if (platform === 'darwin' && ['arm64', 'x64'].includes(arch)) suffix = `mac-${arch}.dmg`;
  // Seit 1.8 heissen die Dateien „Cal-Nspire-…“; ältere Releases nur „Nspire-Datei-Manager-…“
  const assets = Array.isArray(release.assets) ? release.assets : [];
  let installer = null, found = null;
  for (const stem of suffix ? STEMS : []) {
    const name = `${stem}-${version}-${suffix}`;
    found = assets.find(asset => asset?.name === name && asset.state === 'uploaded');
    if (found) { installer = name; break; }
  }
  const tag = release.tag_name;
  const url = found ? `${RELEASES}/download/${tag}/${installer}` : `${RELEASES}/tag/${tag}`;
  // Selbst installieren nur mit Prüfsumme von GitHub
  const sha256 = found && /^sha256:([0-9a-f]{64})$/i.exec(found.digest || '');
  return {
    version,
    download: !!found,
    url,
    notes: releaseNotes(release.body),
    asset: sha256 && Number.isSafeInteger(found.size) && found.size > 0
      ? { name: installer, size: found.size, sha256: sha256[1].toLowerCase(), url }
      : null
  };
}

module.exports = { findUpdate, releaseNotes, versionParts, RELEASES, STEMS };
