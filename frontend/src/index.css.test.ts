import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Between CSS cascade layers, the LATER layer wins even against a more specific
// selector. So the order in index.css's `@layer a, b, c;` line decides whether the
// Neo4j design system (NDL, used by the /app graph builder) or Tailwind's reset wins.
// jsdom can't compute real cascade-layer styles, so this test checks the order itself.
// __dirname is this test file's folder on disk (vitest provides it).
const css = readFileSync(join(__dirname, 'index.css'), 'utf8');

function declaredLayerOrder(source: string): string[] {
  // 1. Find the first statement-form declaration: `@layer name, name, ...;`
  const match = source.match(/@layer\s+([\w-]+(?:\s*,\s*[\w-]+)+)\s*;/);
  if (!match) {
    throw new Error('index.css has no `@layer a, b, ...;` order declaration');
  }
  // 2. Split it into the individual layer names, in order.
  return match[1].split(',').map((name) => name.trim());
}

describe('index.css cascade layer order', () => {
  const order = declaredLayerOrder(css);
  const at = (name: string) => order.indexOf(name);

  it('puts NDL after Tailwind base, so its button and checkbox styles beat the reset', () => {
    // Regression: with `ndl` first, Tailwind's `button { padding: 0; background: transparent }`
    // beat `.ndl-btn`, and every graph-builder button rendered as plain text.
    expect(at('base')).toBeGreaterThanOrEqual(0);
    expect(at('ndl')).toBeGreaterThan(at('base'));
  });

  it("puts CORA's own base rules after NDL, so NDL's bundled reset can't undo them", () => {
    expect(at('cora-base')).toBeGreaterThan(at('ndl'));
  });

  it('keeps components and utilities last, so Tailwind classes still win over NDL', () => {
    expect(at('components')).toBeGreaterThan(at('cora-base'));
    expect(at('utilities')).toBe(order.length - 1);
  });
});
