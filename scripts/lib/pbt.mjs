import assert from 'node:assert/strict';

export function createPrng(seed = 0x5eed1234) {
  let state = seed >>> 0;
  return {
    nextUint32() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return (t ^ (t >>> 14)) >>> 0;
    },
    nextFloat() {
      return this.nextUint32() / 0x100000000;
    },
    nextInt(min, max) {
      if (max <= min) return min;
      return min + Math.floor(this.nextFloat() * (max - min + 1));
    }
  };
}

export const arb = {
  constant(value) {
    return { generate: () => value, shrink: () => [] };
  },
  bool() {
    return {
      generate: (rng) => rng.nextFloat() < 0.5,
      shrink: (v) => (v ? [false] : [])
    };
  },
  int(min = -1000, max = 1000) {
    return {
      generate: (rng) => rng.nextInt(min, max),
      shrink(v) {
        const out = [];
        const target = min <= 0 && 0 <= max ? 0 : min;
        if (v === target) return out;
        out.push(target);
        let diff = v - target;
        while (Math.abs(diff) > 1) {
          diff = Math.trunc(diff / 2);
          const cand = v - diff;
          if (cand >= min && cand <= max && cand !== v && cand !== target) out.push(cand);
        }
        return out;
      }
    };
  },
  float(min = -1000, max = 1000, { includeSpecial = false } = {}) {
    return {
      generate(rng) {
        if (includeSpecial && rng.nextFloat() < 0.12) {
          const specials = [-0, 0, NaN, Infinity, -Infinity];
          return specials[rng.nextInt(0, specials.length - 1)];
        }
        return min + rng.nextFloat() * (max - min);
      },
      shrink(v) {
        if (!Number.isFinite(v)) return [0, min];
        if (Object.is(v, 0) || Object.is(v, -0)) return [];
        const target = min <= 0 && 0 <= max ? 0 : min;
        return [target, Number(((v + target) / 2).toFixed(4))].filter((c) => c !== v);
      }
    };
  },
  oneOf(items) {
    return {
      generate: (rng) => items[rng.nextInt(0, items.length - 1)],
      shrink: (v) => (v === items[0] ? [] : [items[0]])
    };
  },
  union(arbs) {
    return {
      generate(rng) {
        const idx = rng.nextInt(0, arbs.length - 1);
        return { __idx: idx, value: arbs[idx].generate(rng) };
      },
      unwrap: true
    };
  },
  string({ minLen = 0, maxLen = 24, alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_./:#%?=&;()<>\\\'" ' } = {}) {
    return {
      generate(rng) {
        const len = rng.nextInt(minLen, maxLen);
        let s = '';
        for (let i = 0; i < len; i += 1) s += alphabet[rng.nextInt(0, alphabet.length - 1)];
        return s;
      },
      shrink(s) {
        if (typeof s !== 'string' || s.length <= minLen) return [];
        const out = [];
        if (minLen === 0) out.push('');
        const half = Math.max(minLen, Math.floor(s.length / 2));
        if (half < s.length) out.push(s.slice(0, half), s.slice(s.length - half));
        if (s.length - 1 >= minLen) out.push(s.slice(0, -1));
        return [...new Set(out)];
      }
    };
  },
  ident(maxLen = 12) {
    return this.string({ minLen: 1, maxLen, alphabet: 'abcdefghijklmnopqrstuvwxyz0123456789_' });
  },
  array(itemArb, { minLen = 0, maxLen = 12 } = {}) {
    return {
      generate(rng) {
        const len = rng.nextInt(minLen, maxLen);
        const arr = new Array(len);
        for (let i = 0; i < len; i += 1) arr[i] = unwrapVal(itemArb, itemArb.generate(rng));
        return arr;
      },
      shrink(arr) {
        if (!Array.isArray(arr) || arr.length <= minLen) return [];
        const out = [];
        if (minLen === 0) out.push([]);
        const half = Math.max(minLen, Math.floor(arr.length / 2));
        if (half < arr.length) out.push(arr.slice(0, half));
        if (arr.length - 1 >= minLen) out.push(arr.slice(0, -1));
        return out;
      }
    };
  },
  tuple(...arbs) {
    return {
      generate: (rng) => arbs.map((a) => unwrapVal(a, a.generate(rng))),
      shrink(tup) {
        const out = [];
        for (let i = 0; i < arbs.length; i += 1) {
          const shrinks = arbs[i].shrink ? arbs[i].shrink(tup[i]) : [];
          for (const sv of shrinks.slice(0, 3)) {
            const copy = tup.slice();
            copy[i] = sv;
            out.push(copy);
          }
        }
        return out;
      }
    };
  },
  record(shape) {
    const keys = Object.keys(shape);
    return {
      generate(rng) {
        const obj = {};
        for (const k of keys) obj[k] = unwrapVal(shape[k], shape[k].generate(rng));
        return obj;
      },
      shrink(rec) {
        const out = [];
        for (const k of keys) {
          const shrinks = shape[k].shrink ? shape[k].shrink(rec[k]) : [];
          for (const sv of shrinks.slice(0, 2)) out.push({ ...rec, [k]: sv });
        }
        return out;
      }
    };
  },
  map(baseArb, fn) {
    return {
      generate: (rng) => fn(unwrapVal(baseArb, baseArb.generate(rng))),
      shrink: () => []
    };
  }
};

function unwrapVal(a, raw) {
  return a.unwrap && raw && typeof raw === 'object' ? raw.value : raw;
}

export async function forAll(arbitrary, predicate, { runs = 200, seed = 0x20261207, label = 'property' } = {}) {
  const rng = createPrng(seed);
  for (let trial = 0; trial < runs; trial += 1) {
    const raw = arbitrary.generate(rng);
    let current = unwrapVal(arbitrary, raw);
    let failure = null;
    try {
      const ok = await predicate(current, trial);
      if (ok === false) failure = new Error(`Predicate returned false`);
    } catch (err) {
      failure = err;
    }
    if (!failure) continue;

    let shrinks = 0;
    if (typeof arbitrary.shrink === 'function') {
      let improved = true;
      while (improved && shrinks < 32) {
        improved = false;
        for (const cand of arbitrary.shrink(current)) {
          try {
            const ok = await predicate(cand, trial);
            if (ok === false) throw new Error('Predicate returned false');
          } catch (shrunkErr) {
            current = cand;
            failure = shrunkErr;
            shrinks += 1;
            improved = true;
            break;
          }
        }
      }
    }
    assert.fail(
      `[PBT:${label}] Failed at trial #${trial} (seed=0x${seed.toString(16)}, shrinks=${shrinks})\n` +
      `Minimal counterexample: ${JSON.stringify(current)}\n` +
      `Cause: ${failure?.stack || failure?.message || String(failure)}`
    );
  }
}
