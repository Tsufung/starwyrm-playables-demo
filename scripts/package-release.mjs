import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const distDir = path.join(projectRoot, 'dist');
const outZip = path.join(projectRoot, 'youtube-playable-release.zip');

if (!fs.existsSync(path.join(distDir, 'index.html'))) {
  console.error('[package-release] dist/index.html not found. Run npm run build first.');
  process.exit(1);
}

// Static audit: ensure zero disallowed external URLs in dist/
const allowedHosts = ['https://www.youtube.com/game_api/v1', 'http://www.w3.org/2000/svg'];
const urlRegex = /https?:\/\/[^\s"'`<>)]+/g;
const violations = [];

function scanDir(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      scanDir(full);
    } else if (/\.(html|js|css|json)$/i.test(entry.name)) {
      const content = fs.readFileSync(full, 'utf8');
      const matches = content.match(urlRegex) || [];
      for (const m of matches) {
        if (!allowedHosts.some((ok) => m.startsWith(ok))) {
          violations.push({ file: path.relative(distDir, full), url: m });
        }
      }
    }
  }
}

scanDir(distDir);
if (violations.length > 0) {
  console.error('[package-release] External URL audit FAILED:', violations);
  process.exit(1);
}
console.log('[package-release] External URL audit PASSED (0 unauthorized external URLs).');

if (fs.existsSync(outZip)) fs.unlinkSync(outZip);

if (process.platform === 'win32') {
  const psScript = `
    $ErrorActionPreference = 'Stop'
    Compress-Archive -Path "${distDir}\\*" -DestinationPath "${outZip}" -CompressionLevel Optimal -Force
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = [System.IO.Compression.ZipFile]::OpenRead("${outZip}")
    try {
      $entries = $zip.Entries | ForEach-Object { $_.FullName }
      if (-not ($entries -contains 'index.html')) {
        throw 'index.html is missing at ZIP root!'
      }
      Write-Host "ZIP entries verified:"
      $entries | ForEach-Object { Write-Host "  - $_" }
    } finally {
      $zip.Dispose()
    }
  `;
  execFileSync('powershell', ['-NoProfile', '-Command', psScript], { stdio: 'inherit' });
} else {
  execFileSync('zip', ['-r', '-9', outZip, '.'], { cwd: distDir, stdio: 'inherit' });
}

const stat = fs.statSync(outZip);
console.log(
  `[package-release] Built ${path.basename(outZip)} (${stat.size} bytes / ${(stat.size / (1024 * 1024)).toFixed(4)} MB)`
);
