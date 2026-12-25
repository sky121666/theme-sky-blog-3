import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rewriteBuildImportsWithVersion } from './lib/vite-import-versioning.mjs';

const Q = 'v=1.1.1-rc.1&r=abc123';

test('rewrites minified and multiline static imports and side-effect imports', () => {
  const input = [
    'import{a as b}from"./chunks/core.js";',
    'import * as ns from "../shared/util.js";',
    'import {',
    '  foo,',
    '  "bar-baz" as bar',
    '} from "./chunks/multi.js";',
    'import"./chunks/side-effect.js";',
    "import '../chunks/single-quote.js';"
  ].join('\n');

  const expected = [
    `import{a as b}from"./chunks/core.js?${Q}";`,
    `import * as ns from "../shared/util.js?${Q}";`,
    'import {',
    '  foo,',
    '  "bar-baz" as bar',
    `} from "./chunks/multi.js?${Q}";`,
    `import"./chunks/side-effect.js?${Q}";`,
    `import '../chunks/single-quote.js?${Q}';`
  ].join('\n');

  assert.equal(rewriteBuildImportsWithVersion(input, Q), expected);
});

test('rewrites re-exports but leaves export default string literals untouched', () => {
  const input = [
    'export{a,b as"default"}from"./chunks/reexport.js";',
    'export * from "../chunks/all.js";',
    'export * as ns from "./chunks/ns.js";',
    'export default "./chunks/not-a-reexport.js";',
    'export const path = "./chunks/literal.js";'
  ].join('\n');

  const expected = [
    `export{a,b as"default"}from"./chunks/reexport.js?${Q}";`,
    `export * from "../chunks/all.js?${Q}";`,
    `export * as ns from "./chunks/ns.js?${Q}";`,
    'export default "./chunks/not-a-reexport.js";',
    'export const path = "./chunks/literal.js";'
  ].join('\n');

  assert.equal(rewriteBuildImportsWithVersion(input, Q), expected);
});

test('rewrites dynamic imports including whitespace, comments, and import attributes', () => {
  const input = [
    'const p1 = import("./chunks/lazy.js");',
    'const p2 = import( /* @vite-ignore */ "../chunks/lazy2.js" );',
    'const p3 = import("./chunks/lazy3.js", { with: { type: "javascript" } });',
    'const nope = loader.import("./chunks/method.js");',
    'const meta = import.meta.url;'
  ].join('\n');

  const expected = [
    `const p1 = import("./chunks/lazy.js?${Q}");`,
    `const p2 = import( /* @vite-ignore */ "../chunks/lazy2.js?${Q}" );`,
    `const p3 = import("./chunks/lazy3.js?${Q}", { with: { type: "javascript" } });`,
    'const nope = loader.import("./chunks/method.js");',
    'const meta = import.meta.url;'
  ].join('\n');

  assert.equal(rewriteBuildImportsWithVersion(input, Q), expected);
});

test('ignores comments, string literals, regex literals, and plain template text while rewriting template expressions', () => {
  const input = [
    '// import x from "./chunks/comment.js";',
    '/* export * from "./chunks/block-comment.js"; dep.endsWith(".css") */',
    'const s1 = "import x from \'./chunks/in-string.js\'";',
    "const s2 = 'dep.endsWith(\".css\")';",
    'const re = /import\\s+"\\.\\/chunks\\/re\\.js"/g;',
    'const t1 = `import "./chunks/in-template.js"`;',
    'const t2 = `prefix ${import("./chunks/real-in-template.js")} suffix`;'
  ].join('\n');

  const expected = [
    '// import x from "./chunks/comment.js";',
    '/* export * from "./chunks/block-comment.js"; dep.endsWith(".css") */',
    'const s1 = "import x from \'./chunks/in-string.js\'";',
    "const s2 = 'dep.endsWith(\".css\")';",
    'const re = /import\\s+"\\.\\/chunks\\/re\\.js"/g;',
    'const t1 = `import "./chunks/in-template.js"`;',
    `const t2 = \`prefix \${import("./chunks/real-in-template.js?${Q}")} suffix\`;`
  ].join('\n');

  assert.equal(rewriteBuildImportsWithVersion(input, Q), expected);
});

test('rewrites Vite preload-helper chunk asset arrays and .endsWith(".css") idempotently', () => {
  const input = [
    'const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["js/chunks/a.js","css/chunks/b.css","js/chunks/already.js?v=0"]))) => i.map(i=>d[i]);',
    'const isCss = dep.endsWith(".css") || other.endsWith(\'.css\');',
    'import "./chunks/already.js?v=0";'
  ].join('\n');

  const expected = [
    `const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["js/chunks/a.js?${Q}","css/chunks/b.css?${Q}","js/chunks/already.js?v=0"]))) => i.map(i=>d[i]);`,
    'const isCss = dep.split("?")[0].endsWith(".css") || other.split(\'?\')[0].endsWith(\'.css\');',
    'import "./chunks/already.js?v=0";'
  ].join('\n');

  const once = rewriteBuildImportsWithVersion(input, Q);
  assert.equal(once, expected);
  // Idempotent on second pass
  assert.equal(rewriteBuildImportsWithVersion(once, Q), expected);
});
