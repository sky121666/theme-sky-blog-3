const RELATIVE_JS_SPECIFIER_RE = /^\.{1,2}\/[^"'?#]+\.js$/;
const CHUNK_ASSET_PATH_RE = /^(?:js|css)\/chunks\/[^"'?#]+\.(?:js|css)$/;

const REGEX_PRECEDING_KEYWORDS = new Set([
  'return',
  'case',
  'throw',
  'in',
  'of',
  'typeof',
  'void',
  'delete',
  'new',
  'yield',
  'await',
  'else',
  'do',
  'export',
  'default'
]);

const REGEX_PRECEDING_PUNCTS = new Set([
  '(',
  '[',
  '{',
  ',',
  ';',
  ':',
  '?',
  '=',
  '=>',
  '!',
  '~',
  '+',
  '-',
  '*',
  '/',
  '%',
  '&',
  '|',
  '^',
  '<',
  '>',
  '...',
  '&&',
  '||',
  '??',
  '==',
  '!=',
  '===',
  '!==',
  '<=',
  '>=',
  '<<',
  '>>',
  '>>>',
  '+=',
  '-=',
  '*=',
  '/=',
  '%=',
  '**=',
  '<<=',
  '>>=',
  '>>>=',
  '&=',
  '|=',
  '^=',
  '&&=',
  '||=',
  '??='
]);

const MULTI_CHAR_PUNCTS = [
  '>>>=',
  '===',
  '!==',
  '>>>',
  '...',
  '**=',
  '<<=',
  '>>=',
  '&&=',
  '||=',
  '??=',
  '=>',
  '++',
  '--',
  '?.',
  '&&',
  '||',
  '??',
  '==',
  '!=',
  '<=',
  '>=',
  '<<',
  '>>',
  '**',
  '+=',
  '-=',
  '*=',
  '/=',
  '%=',
  '&=',
  '|=',
  '^='
];

function isIdentStart(ch) {
  return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_' || ch === '$' || ch.charCodeAt(0) >= 0x80;
}

function isIdentPart(ch) {
  return isIdentStart(ch) || (ch >= '0' && ch <= '9');
}

function canStartRegex(prevToken) {
  if (!prevToken) return true;
  if (prevToken.type === 'ident') return REGEX_PRECEDING_KEYWORDS.has(prevToken.value);
  if (prevToken.type === 'punct') return REGEX_PRECEDING_PUNCTS.has(prevToken.value);
  return false;
}

function tokenizeJs(source) {
  const tokens = [];
  const len = source.length;
  let i = 0;
  // Stack of brace depths for nested `${ ... }` inside template literals.
  const templateBraceStack = [];

  const scanTemplateChunk = (startIdx) => {
    let j = startIdx + 1;
    while (j < len) {
      const ch = source[j];
      if (ch === '\\') {
        j += 2;
        continue;
      }
      if (ch === '`') {
        tokens.push({ type: 'template', start: startIdx, end: j + 1, value: source.slice(startIdx, j + 1) });
        return j + 1;
      }
      if (ch === '$' && source[j + 1] === '{') {
        tokens.push({ type: 'template_head', start: startIdx, end: j + 2, value: source.slice(startIdx, j + 2) });
        templateBraceStack.push(0);
        return j + 2;
      }
      j += 1;
    }
    tokens.push({ type: 'template', start: startIdx, end: len, value: source.slice(startIdx) });
    return len;
  };

  while (i < len) {
    const ch = source[i];

    // Whitespace
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\f' || ch === '\v' || ch === '\uFEFF') {
      i += 1;
      continue;
    }

    // Line comment (and hashbang at start of file)
    if ((ch === '/' && source[i + 1] === '/') || (i === 0 && ch === '#' && source[i + 1] === '!')) {
      i += 2;
      while (i < len && source[i] !== '\n' && source[i] !== '\r') i += 1;
      continue;
    }

    // Block comment
    if (ch === '/' && source[i + 1] === '*') {
      i += 2;
      while (i < len && !(source[i] === '*' && source[i + 1] === '/')) i += 1;
      i = Math.min(len, i + 2);
      continue;
    }

    // String literal
    if (ch === '"' || ch === "'") {
      const start = i;
      const quote = ch;
      i += 1;
      while (i < len) {
        const c = source[i];
        if (c === '\\') {
          i += 2;
          continue;
        }
        if (c === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      tokens.push({
        type: 'string',
        start,
        end: i,
        quote,
        raw: source.slice(start, i),
        value: source.slice(start + 1, Math.max(start + 1, i - 1))
      });
      continue;
    }

    // Template literal
    if (ch === '`') {
      i = scanTemplateChunk(i);
      continue;
    }

    // Closing brace of `${ ... }` inside a template literal
    if (ch === '}' && templateBraceStack.length > 0) {
      const top = templateBraceStack[templateBraceStack.length - 1];
      if (top === 0) {
        templateBraceStack.pop();
        i = scanTemplateChunk(i);
        continue;
      }
      templateBraceStack[templateBraceStack.length - 1] = top - 1;
      tokens.push({ type: 'punct', start: i, end: i + 1, value: '}' });
      i += 1;
      continue;
    }

    if (ch === '{' && templateBraceStack.length > 0) {
      templateBraceStack[templateBraceStack.length - 1] += 1;
      tokens.push({ type: 'punct', start: i, end: i + 1, value: '{' });
      i += 1;
      continue;
    }

    // Regex literal vs division operator
    if (ch === '/' && canStartRegex(tokens[tokens.length - 1])) {
      const start = i;
      i += 1;
      let inClass = false;
      while (i < len) {
        const c = source[i];
        if (c === '\\') {
          i += 2;
          continue;
        }
        if (c === '[') {
          inClass = true;
        } else if (c === ']') {
          inClass = false;
        } else if (c === '/' && !inClass) {
          i += 1;
          while (i < len && isIdentPart(source[i])) i += 1;
          break;
        } else if (c === '\n' || c === '\r') {
          break;
        }
        i += 1;
      }
      tokens.push({ type: 'regex', start, end: i, value: source.slice(start, i) });
      continue;
    }

    // Identifier / keyword
    if (isIdentStart(ch)) {
      const start = i;
      i += 1;
      while (i < len && isIdentPart(source[i])) i += 1;
      tokens.push({ type: 'ident', start, end: i, value: source.slice(start, i) });
      continue;
    }

    // Number literal
    if ((ch >= '0' && ch <= '9') || (ch === '.' && source[i + 1] >= '0' && source[i + 1] <= '9')) {
      const start = i;
      i += 1;
      while (i < len && (isIdentPart(source[i]) || source[i] === '.' || ((source[i] === '+' || source[i] === '-') && (source[i - 1] === 'e' || source[i - 1] === 'E')))) {
        i += 1;
      }
      tokens.push({ type: 'number', start, end: i, value: source.slice(start, i) });
      continue;
    }

    // Multi-char punctuators
    let matchedPunct = '';
    for (const p of MULTI_CHAR_PUNCTS) {
      if (source.startsWith(p, i)) {
        matchedPunct = p;
        break;
      }
    }
    if (matchedPunct) {
      tokens.push({ type: 'punct', start: i, end: i + matchedPunct.length, value: matchedPunct });
      i += matchedPunct.length;
      continue;
    }

    tokens.push({ type: 'punct', start: i, end: i + 1, value: ch });
    i += 1;
  }

  return tokens;
}

function isPropertyOrMethodName(tokens, index) {
  const prev = tokens[index - 1];
  if (prev?.type === 'punct' && (prev.value === '.' || prev.value === '?.')) {
    return true;
  }
  const next = tokens[index + 1];
  if (next?.type === 'punct' && next.value === ':') {
    return true;
  }
  return false;
}

/**
 * Rewrite relative static/dynamic ES module imports, re-exports, Vite preload chunk
 * paths, and preload-helper `.endsWith(".css")` checks using a lexical JS scanner
 * so comments, string literals, template literals, and multiline statements are
 * handled accurately.
 */
export function rewriteBuildImportsWithVersion(source, buildVersionQuery) {
  if (!source || !buildVersionQuery) {
    return source;
  }

  const versionSuffix = `?${buildVersionQuery}`;
  const tokens = tokenizeJs(source);
  const replacements = new Map();

  const appendVersionToStringToken = (token) => {
    if (!token || token.type !== 'string' || token.value.includes('?')) {
      return;
    }
    if (replacements.has(token.start)) {
      return;
    }
    replacements.set(token.start, {
      start: token.start,
      end: token.end,
      text: `${token.quote}${token.value}${versionSuffix}${token.quote}`
    });
  };

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];

    // 1. Static & dynamic `import`
    if (token.type === 'ident' && token.value === 'import' && !isPropertyOrMethodName(tokens, i)) {
      const next = tokens[i + 1];
      if (!next) continue;

      // `import.meta`
      if (next.type === 'punct' && next.value === '.') {
        continue;
      }

      // Dynamic `import("./chunk.js")` or `import("./chunk.js", { ... })`
      if (next.type === 'punct' && next.value === '(') {
        const prev = tokens[i - 1];
        if (prev?.type === 'ident' && prev.value === 'function') {
          continue;
        }
        const arg = tokens[i + 2];
        const afterArg = tokens[i + 3];
        if (
          arg?.type === 'string' &&
          afterArg?.type === 'punct' &&
          (afterArg.value === ')' || afterArg.value === ',') &&
          RELATIVE_JS_SPECIFIER_RE.test(arg.value)
        ) {
          appendVersionToStringToken(arg);
        }
        continue;
      }

      // Side-effect `import "./chunk.js"`
      if (next.type === 'string') {
        if (RELATIVE_JS_SPECIFIER_RE.test(next.value)) {
          appendVersionToStringToken(next);
        }
        continue;
      }

      // Static `import ... from "./chunk.js"` (handles multiline, `as`, `{ "a" as b }`)
      let braceDepth = 0;
      for (let j = i + 1; j < tokens.length; j += 1) {
        const t = tokens[j];
        if (t.type === 'punct' && t.value === '{') {
          braceDepth += 1;
        } else if (t.type === 'punct' && t.value === '}') {
          braceDepth = Math.max(0, braceDepth - 1);
        } else if (braceDepth === 0 && t.type === 'punct' && t.value === ';') {
          break;
        } else if (braceDepth === 0 && t.type === 'ident' && t.value === 'from') {
          const spec = tokens[j + 1];
          if (spec?.type === 'string' && RELATIVE_JS_SPECIFIER_RE.test(spec.value)) {
            appendVersionToStringToken(spec);
          }
          i = j;
          break;
        }
      }
      continue;
    }

    // 2. Re-exports: `export { ... } from "./x.js"` and `export * [as ns] from "./x.js"`
    if (token.type === 'ident' && token.value === 'export' && !isPropertyOrMethodName(tokens, i)) {
      let cursor = i + 1;
      if (tokens[cursor]?.type === 'ident' && tokens[cursor].value === 'type') {
        cursor += 1;
      }
      const next = tokens[cursor];
      if (!next || next.type !== 'punct' || (next.value !== '{' && next.value !== '*')) {
        continue;
      }
      let braceDepth = 0;
      for (let j = cursor; j < tokens.length; j += 1) {
        const t = tokens[j];
        if (t.type === 'punct' && t.value === '{') {
          braceDepth += 1;
        } else if (t.type === 'punct' && t.value === '}') {
          braceDepth = Math.max(0, braceDepth - 1);
        } else if (braceDepth === 0 && t.type === 'punct' && t.value === ';') {
          break;
        } else if (braceDepth === 0 && t.type === 'ident' && t.value === 'from') {
          const spec = tokens[j + 1];
          if (spec?.type === 'string' && RELATIVE_JS_SPECIFIER_RE.test(spec.value)) {
            appendVersionToStringToken(spec);
          }
          i = j;
          break;
        }
      }
      continue;
    }

    // 3. Vite preload-helper chunk map strings: `"js/chunks/..."` / `"css/chunks/..."`
    if (token.type === 'string' && CHUNK_ASSET_PATH_RE.test(token.value)) {
      appendVersionToStringToken(token);
      continue;
    }

    // 4. Vite preload-helper `.endsWith(".css")` / `.endsWith('.css')`
    if (
      token.type === 'punct' &&
      token.value === '.' &&
      tokens[i + 1]?.type === 'ident' &&
      tokens[i + 1].value === 'endsWith' &&
      tokens[i + 2]?.type === 'punct' &&
      tokens[i + 2].value === '(' &&
      tokens[i + 3]?.type === 'string' &&
      tokens[i + 3].value === '.css' &&
      tokens[i + 4]?.type === 'punct' &&
      tokens[i + 4].value === ')'
    ) {
      const alreadySplit =
        tokens[i - 1]?.type === 'punct' && tokens[i - 1].value === ']' &&
        tokens[i - 2]?.type === 'number' && tokens[i - 2].value === '0' &&
        tokens[i - 3]?.type === 'punct' && tokens[i - 3].value === '[' &&
        tokens[i - 4]?.type === 'punct' && tokens[i - 4].value === ')' &&
        tokens[i - 5]?.type === 'string' && tokens[i - 5].value === '?' &&
        tokens[i - 6]?.type === 'punct' && tokens[i - 6].value === '(' &&
        tokens[i - 7]?.type === 'ident' && tokens[i - 7].value === 'split' &&
        tokens[i - 8]?.type === 'punct' && tokens[i - 8].value === '.';
      if (!alreadySplit && !replacements.has(token.start)) {
        const q = tokens[i + 3].quote;
        replacements.set(token.start, {
          start: token.start,
          end: tokens[i + 4].end,
          text: `.split(${q}?${q})[0].endsWith(${q}.css${q})`
        });
      }
      i += 4;
    }
  }

  if (replacements.size === 0) {
    return source;
  }

  const ordered = [...replacements.values()].sort((a, b) => a.start - b.start);
  let result = '';
  let lastIndex = 0;
  for (const edit of ordered) {
    if (edit.start < lastIndex) continue;
    result += source.slice(lastIndex, edit.start) + edit.text;
    lastIndex = edit.end;
  }
  result += source.slice(lastIndex);
  return result;
}
