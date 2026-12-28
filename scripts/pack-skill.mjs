#!/usr/bin/env node
// Packs static/skills/rhino into the files people and installers download.
// Runs before `npm run start` and `npm run build`; the output is not committed.
//
//   skills/rhino.tar.gz          the one-line install on the landing page
//   skills/rhino.zip             the download button
//   skills/rhino/manifest.json   the file list `rhino:install` reads
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import JSZip from 'jszip';

const skillsDir = resolve(dirname(fileURLToPath(import.meta.url)), '../static/skills');
const skillDir = join(skillsDir, 'rhino');

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  });

const files = walk(skillDir)
  .map((path) => ({ name: relative(skillDir, path).split(sep).join('/'), data: readFileSync(path) }))
  .filter(({ name }) => name !== 'manifest.json' && !name.split('/').some((part) => part.startsWith('.')))
  .sort((a, b) => (a.name < b.name ? -1 : 1));

// Fixed timestamp, so the same skill always produces the same archive.
const MTIME = Date.UTC(2026, 0, 1) / 1000;

function tarEntry(name, data) {
  if (Buffer.byteLength(name) > 100) throw new Error(`Path too long for the archive: ${name}`);
  const header = Buffer.alloc(512);
  const octal = (number, length) => number.toString(8).padStart(length - 1, '0') + '\0';
  header.write(name, 0);
  header.write(octal(0o644, 8), 100);
  header.write(octal(0, 8), 108);
  header.write(octal(0, 8), 116);
  header.write(octal(data.length, 12), 124);
  header.write(octal(MTIME, 12), 136);
  header.write('        ', 148);
  header.write('0', 156);
  header.write('ustar\0' + '00', 257);
  const checksum = header.reduce((sum, byte) => sum + byte, 0);
  header.write(checksum.toString(8).padStart(6, '0') + '\0 ', 148);
  return Buffer.concat([header, data, Buffer.alloc((512 - (data.length % 512)) % 512)]);
}

const tar = Buffer.concat([...files.map(({ name, data }) => tarEntry(`rhino/${name}`, data)), Buffer.alloc(1024)]);
writeFileSync(join(skillsDir, 'rhino.tar.gz'), gzipSync(tar, { level: 9 }));

const zip = new JSZip();
for (const { name, data } of files) zip.file(`rhino/${name}`, data, { date: new Date(MTIME * 1000) });
writeFileSync(join(skillsDir, 'rhino.zip'), await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));

const manifest = {
  name: 'rhino',
  files: files.map(({ name, data }) => ({ path: name, sha256: createHash('sha256').update(data).digest('hex') })),
};
writeFileSync(join(skillDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

console.log(`Packed the rhino skill: ${files.length} files.`);
