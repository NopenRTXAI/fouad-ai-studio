#!/usr/bin/env node
// Verifies that every route file only exports valid Next.js route handlers.
const fs = require('fs');
const path = require('path');
const ALLOWED = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS', 'runtime', 'dynamic', 'dynamicParams', 'revalidate', 'fetchCache', 'preferredRegion', 'maxDuration', 'generateStaticParams', 'generateMetadata']);
let bad = 0;
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (p.endsWith('/route.ts')) {
      const src = fs.readFileSync(p, 'utf8');
      const names = [...src.matchAll(/^export\s+(?:const|let|var|async\s+function|function)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
      const reexports = [...src.matchAll(/^export\s*\{([^}]*)\}/gm)];
      const badNames = names.filter((n) => !ALLOWED.has(n));
      if (badNames.length || reexports.length) {
        bad++;
        console.log(`✗ ${p}: ${badNames.join(', ')} ${reexports.length ? '+ re-exports' : ''}`);
      }
    }
  }
})(path.join(process.cwd(), 'app'));
if (!bad) console.log('✓ all route files export only handlers');
process.exit(bad ? 1 : 0);
