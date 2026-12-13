// Renames the CommonJS build to .cjs / .d.cts and fixes its relative requires.
import { readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = 'dist/cjs';
for (const file of readdirSync(dir)) {
    const path = join(dir, file);
    const fix = (s) => s.replace(/(require\(|from )(['"])(\.\.?\/[^'"]+?)(?:\.js)?\2/g, (_, p, q, m) => `${p}${q}${m}${file.endsWith('.d.ts') ? '.cjs' : '.cjs'}${q}`);
    writeFileSync(path, fix(readFileSync(path, 'utf8')));
    if (file.endsWith('.d.ts')) renameSync(path, path.replace(/\.d\.ts$/, '.d.cts'));
    else if (file.endsWith('.js')) renameSync(path, path.replace(/\.js$/, '.cjs'));
}
