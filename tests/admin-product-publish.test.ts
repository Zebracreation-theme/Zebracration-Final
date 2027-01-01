import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('product publish only applies a slug conflict from the matching SEO preflight', () => {
  const source = readFileSync(new URL('../src/components/AdminDashboard.tsx', import.meta.url), 'utf8');

  assert.match(
    source,
    /preflightReport\?\.slug\s*===\s*candidateSlug\s*&&\s*!preflightReport\.checks\.slugUnique/,
  );
  assert.match(source, /Google controls crawl and indexing timing/);
});
