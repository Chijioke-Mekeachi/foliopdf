/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Runtime polyfills for modern ECMAScript APIs (ES2023–ES2026) required by
 * pdfjs-dist v6+ across Safari, Firefox, and older mobile WebViews.
 * Safe to import in both Window and Web Worker global scopes.
 */

function defineProtoMethod(proto: object, name: string, fn: (...args: any[]) => any): void {
  if (!(name in proto)) {
    Object.defineProperty(proto, name, {
      value: fn,
      writable: true,
      configurable: true,
      enumerable: false,
    });
  }
}

function defineStaticMethod(target: object, name: string, fn: (...args: any[]) => any): void {
  if (!(name in target)) {
    Object.defineProperty(target, name, {
      value: fn,
      writable: true,
      configurable: true,
      enumerable: false,
    });
  }
}

// 1. Map & WeakMap upsert (getOrInsert / getOrInsertComputed)
defineProtoMethod(Map.prototype, 'getOrInsert', function <K, V>(this: Map<K, V>, key: K, defaultValue: V): V {
  if (this.has(key)) {
    return this.get(key) as V;
  }
  this.set(key, defaultValue);
  return defaultValue;
});

defineProtoMethod(
  Map.prototype,
  'getOrInsertComputed',
  function <K, V>(this: Map<K, V>, key: K, callbackfn: (key: K) => V): V {
    if (this.has(key)) {
      return this.get(key) as V;
    }
    if (typeof callbackfn !== 'function') {
      throw new TypeError('callbackfn is not a function');
    }
    const value = callbackfn(key);
    this.set(key, value);
    return value;
  }
);

defineProtoMethod(
  WeakMap.prototype,
  'getOrInsert',
  function <K extends WeakKey, V>(this: WeakMap<K, V>, key: K, defaultValue: V): V {
    if (this.has(key)) {
      return this.get(key) as V;
    }
    this.set(key, defaultValue);
    return defaultValue;
  }
);

defineProtoMethod(
  WeakMap.prototype,
  'getOrInsertComputed',
  function <K extends WeakKey, V>(this: WeakMap<K, V>, key: K, callbackfn: (key: K) => V): V {
    if (this.has(key)) {
      return this.get(key) as V;
    }
    if (typeof callbackfn !== 'function') {
      throw new TypeError('callbackfn is not a function');
    }
    const value = callbackfn(key);
    this.set(key, value);
    return value;
  }
);

// 2. Promise.withResolvers & Promise.try
defineStaticMethod(Promise, 'withResolvers', function <T>(this: PromiseConstructor) {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new this<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
});

defineStaticMethod(
  Promise,
  'try',
  function <T, A extends unknown[]>(this: PromiseConstructor, fn: (...args: A) => T | PromiseLike<T>, ...args: A) {
    return new this<T>((resolve) => {
      resolve(fn(...args));
    });
  }
);

// 3. URL.parse
if (typeof URL !== 'undefined') {
  defineStaticMethod(URL, 'parse', function (url: string | URL, base?: string | URL): URL | null {
    try {
      return base !== undefined ? new URL(url, base) : new URL(url);
    } catch {
      return null;
    }
  });
}

// 4. Math.sumPrecise (Neumaier compensated summation)
defineStaticMethod(Math, 'sumPrecise', function (items: Iterable<number>): number {
  let sum = 0;
  let c = 0;
  let hasAny = false;
  let hasPosInf = false;
  let hasNegInf = false;
  let hasNonNegZero = false;

  for (const val of items) {
    if (typeof val !== 'number') {
      throw new TypeError('Iterator value is not a number');
    }
    hasAny = true;
    if (Number.isNaN(val)) return NaN;
    if (val === Infinity) {
      hasPosInf = true;
      continue;
    }
    if (val === -Infinity) {
      hasNegInf = true;
      continue;
    }
    if (val !== 0 || 1 / val > 0) {
      hasNonNegZero = true;
    }
    const t = sum + val;
    if (Math.abs(sum) >= Math.abs(val)) {
      c += sum - t + val;
    } else {
      c += val - t + sum;
    }
    sum = t;
  }

  if (!hasAny) return -0;
  if (hasPosInf && hasNegInf) return NaN;
  if (hasPosInf) return Infinity;
  if (hasNegInf) return -Infinity;
  const result = sum + c;
  if (result === 0 && !hasNonNegZero) return -0;
  return result;
});

// 5. Uint8Array.fromBase64 / toBase64 / fromHex / toHex
defineStaticMethod(
  Uint8Array,
  'fromBase64',
  function (str: string, options?: { alphabet?: 'base64' | 'base64url'; lastChunkHandling?: string }): Uint8Array {
    let cleaned = String(str).replace(/\s+/g, '');
    if (options?.alphabet === 'base64url') {
      cleaned = cleaned.replace(/-/g, '+').replace(/_/g, '/');
    }
    while (cleaned.length % 4 !== 0) {
      cleaned += '=';
    }
    const bin = atob(cleaned);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }
);

defineProtoMethod(
  Uint8Array.prototype,
  'toBase64',
  function (this: Uint8Array, options?: { alphabet?: 'base64' | 'base64url'; omitPadding?: boolean }): string {
    const chunkSize = 0x8000;
    let bin = '';
    for (let i = 0; i < this.length; i += chunkSize) {
      bin += String.fromCharCode(...this.subarray(i, i + chunkSize));
    }
    let b64 = btoa(bin);
    if (options?.alphabet === 'base64url') {
      b64 = b64.replace(/\+/g, '-').replace(/\//g, '_');
    }
    if (options?.omitPadding) {
      b64 = b64.replace(/=+$/, '');
    }
    return b64;
  }
);

defineStaticMethod(Uint8Array, 'fromHex', function (str: string): Uint8Array {
  const s = String(str);
  if (s.length % 2 !== 0) throw new SyntaxError('Invalid hex string length');
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) {
    const byte = parseInt(s.slice(i * 2, i * 2 + 2), 16);
    if (Number.isNaN(byte)) throw new SyntaxError('Invalid hex character');
    out[i] = byte;
  }
  return out;
});

defineProtoMethod(Uint8Array.prototype, 'toHex', function (this: Uint8Array): string {
  let out = '';
  for (let i = 0; i < this.length; i++) {
    out += this[i].toString(16).padStart(2, '0');
  }
  return out;
});

// 6. Array ES2023 helpers
defineProtoMethod(
  Array.prototype,
  'findLast',
  function <T>(this: T[], predicate: (val: T, index: number, obj: T[]) => boolean, thisArg?: unknown): T | undefined {
    for (let i = this.length - 1; i >= 0; i--) {
      if (predicate.call(thisArg, this[i], i, this)) return this[i];
    }
    return undefined;
  }
);

defineProtoMethod(
  Array.prototype,
  'findLastIndex',
  function <T>(this: T[], predicate: (val: T, index: number, obj: T[]) => boolean, thisArg?: unknown): number {
    for (let i = this.length - 1; i >= 0; i--) {
      if (predicate.call(thisArg, this[i], i, this)) return i;
    }
    return -1;
  }
);

defineProtoMethod(
  Array.prototype,
  'toSorted',
  function <T>(this: T[], compareFn?: (a: T, b: T) => number): T[] {
    return [...this].sort(compareFn);
  }
);

defineProtoMethod(Array.prototype, 'toReversed', function <T>(this: T[]): T[] {
  return [...this].reverse();
});

defineProtoMethod(
  Array.prototype,
  'toSpliced',
  function <T>(this: T[], start: number, deleteCount?: number, ...items: T[]): T[] {
    const copy = [...this];
    if (deleteCount === undefined) {
      copy.splice(start);
    } else {
      copy.splice(start, deleteCount, ...items);
    }
    return copy;
  }
);

export {};
