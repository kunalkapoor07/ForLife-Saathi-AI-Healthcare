/**
 * One spelling for text that people type or speak: lower case, no
 * punctuation, no invisible joiners, Devanagari nukta and nasal signs folded.
 */
export function normalise(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u093c\u0cbc]/g, '') // nukta: ज़ -> ज
    .normalize('NFC')
    .replace(/[\u200b-\u200d\u2060\ufeff]/g, '')
    .replace(/ँ/g, 'ं')
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(/\bcan't\b/g, 'can not')
    .replace(/\bwon't\b/g, 'will not')
    .replace(/n't\b/g, ' not')
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .replace(/(\p{L})\1{2,}/gu, '$1$1') // "pleeease" -> "pleease"
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Hindi in Latin letters has no fixed spelling ("chahiye", "chaahie"). This
 * maps common variants to one form. Used for classifier features only.
 */
export function foldLatin(text: string): string {
  return text
    .replace(/aa+/g, 'a')
    .replace(/(?:ee|ii)+/g, 'i')
    .replace(/(?:oo|uu)+/g, 'u')
    .replace(/chh/g, 'ch')
    .replace(/w/g, 'v')
    .replace(/ph/g, 'f')
    .replace(/z/g, 'j')
    .replace(/iye\b|ie\b/g, 'iye')
    .replace(/([bcdfghjklmnpqrstvxyz])\1+/g, '$1');
}
