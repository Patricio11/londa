// Could a gap between the group open to contact and the comparison group be chance? Two exact
// tests, chosen because the comparison group is often small:
//
//   - for "bet again within 14 days", Fisher's exact test on the two-by-two table;
//   - for the rands deposited, a permutation test on the difference of the two averages, with a
//     fixed seed so the same records always give the same answer.
//
// Both answer one question: if contact made no difference at all, how often would a gap at
// least this large turn up anyway? The answer is said in words, never as a bare p-value.

const logFactorials: number[] = [0];
function logFactorial(n: number): number {
  for (let i = logFactorials.length; i <= n; i++) logFactorials[i] = logFactorials[i - 1]! + Math.log(i);
  return logFactorials[n]!;
}

/**
 * Two-sided Fisher's exact test. `a` of `a + b` in the first group did it, `c` of `c + d` in
 * the second. Returns how likely a table at least this lopsided is when the groups do not differ.
 */
export function fisherExact(a: number, b: number, c: number, d: number): number {
  const row1 = a + b;
  const row2 = c + d;
  const col1 = a + c;
  const total = row1 + row2;
  if (row1 === 0 || row2 === 0 || col1 === 0 || col1 === total) return 1;
  const base = logFactorial(row1) + logFactorial(row2) + logFactorial(col1) + logFactorial(total - col1) - logFactorial(total);
  const prob = (x: number) => Math.exp(base - logFactorial(x) - logFactorial(row1 - x) - logFactorial(col1 - x) - logFactorial(row2 - col1 + x));
  const observed = prob(a);
  let p = 0;
  for (let x = Math.max(0, col1 - row2); x <= Math.min(row1, col1); x++) {
    const px = prob(x);
    if (px <= observed * (1 + 1e-7)) p += px;
  }
  return Math.min(1, p);
}

/** A small seeded generator (mulberry32), so a permutation test gives the same answer every time. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const mean = (xs: readonly number[]) => (xs.length === 0 ? 0 : xs.reduce((s, x) => s + x, 0) / xs.length);

/**
 * Two-sided permutation test on the difference of two averages. The groups are shuffled
 * together `rounds` times; the answer is the share of shuffles with a gap at least as large as
 * the real one (counting the real one, so it is never zero).
 */
export function permutationTest(xs: readonly number[], ys: readonly number[], rounds = 2000, seed = 20261203): number {
  if (xs.length === 0 || ys.length === 0) return 1;
  const observed = Math.abs(mean(xs) - mean(ys));
  const all = [...xs, ...ys];
  const total = all.reduce((s, v) => s + v, 0);
  const random = seeded(seed);
  let asLarge = 0;
  for (let r = 0; r < rounds; r++) {
    // A partial shuffle: only the first group's places need drawing.
    let sumX = 0;
    for (let i = 0; i < xs.length; i++) {
      const j = i + Math.floor(random() * (all.length - i));
      const t = all[i]!;
      all[i] = all[j]!;
      all[j] = t;
      sumX += all[i]!;
    }
    const gap = Math.abs(sumX / xs.length - (total - sumX) / ys.length);
    if (gap >= observed - 1e-9) asLarge += 1;
  }
  return (asLarge + 1) / (rounds + 1);
}

export type Verdict = "very_unlikely" | "unlikely" | "could_be";

export interface ChanceWords {
  verdict: Verdict;
  /** "less than 1 time in 100", "about 1 time in 8". */
  howOften: string;
  sentence: string;
}

/** How likely a gap is to be chance, in words a board member reads without a statistics course. */
export function chanceWords(p: number): ChanceWords {
  if (p < 0.01) {
    return { verdict: "very_unlikely", howOften: "less than 1 time in 100", sentence: "A gap this size would turn up by chance less than 1 time in 100. It is very unlikely to be chance." };
  }
  const n = Math.max(1, Math.round(1 / p));
  const howOften = n === 1 ? "almost every time" : `about 1 time in ${n}`;
  if (p < 0.05) return { verdict: "unlikely", howOften, sentence: `A gap this size would turn up by chance ${howOften}. It is unlikely to be chance.` };
  return { verdict: "could_be", howOften, sentence: `A gap this size would turn up by chance ${howOften}. It could well be chance: more weeks will tell.` };
}
