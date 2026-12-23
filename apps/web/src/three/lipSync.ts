import { SECONDS_PER_WORD } from "@/lib/trial/beats";

/**
 * Which mouth shape (viseme) each letter makes. The numbers are the 15 standard
 * visemes on the models: 1 = P/B/M, 2 = F/V, ... 10 = "ah", 13 = "oh".
 */
const LETTER_TO_VISEME: Record<string, number> = {
  p: 1, b: 1, m: 1, f: 2, v: 2, t: 4, d: 4, l: 4, k: 5, g: 5, c: 5, q: 5, j: 6, s: 7, z: 7, x: 7, n: 8, r: 9,
  a: 10, h: 10, e: 11, i: 12, y: 12, o: 13, w: 14, u: 14,
};

/** The mouth shape at `time` seconds into `text`. 0 means closed. */
export function mouthShape(text: string, time: number): { viseme: number; strength: number } {
  const position = time / SECONDS_PER_WORD;
  const index = Math.floor(position);
  const progress = position - index;
  const word = (text.split(" ")[index] ?? "").toLowerCase().replace(/[^a-z]/g, "");
  if (!word || progress >= 0.9) return { viseme: 0, strength: 0 };

  const letter = word[Math.min(word.length - 1, Math.floor((progress / 0.9) * word.length))];
  const viseme = LETTER_TO_VISEME[letter] ?? 0;
  return { viseme, strength: viseme > 9 ? 0.8 : 0.65 }; // vowels open the mouth wider
}
