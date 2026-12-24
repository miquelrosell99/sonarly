const PARTICLES = new Set(['de', 'la', 'del', 'los', 'las', 'van', 'von', 'der', 'den', 'of', 'the', 'y', 'da', 'di']);

function graphemes(text: string): string[] {
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    return Array.from(segmenter.segment(text), (part) => part.segment);
  }
  return text.match(/\P{M}[\p{M}\u{1F3FB}-\u{1F3FF}]*(?:\u200d\P{M}[\p{M}\u{1F3FB}-\u{1F3FF}]*)*|\r\n|[\s\S]/gu) ?? [];
}

export function getInitials(raw: string | null | undefined): string {
  const spaced = (raw ?? '').trim().replace(/\s+/g, ' ');
  if (!spaced) return '–';
  const words = spaced.split(' ');
  const wordsOnly = words.filter((w, i) => !PARTICLES.has(w.toLocaleLowerCase()) || i === 0 || i === words.length - 1);
  const chosen = wordsOnly.length > 0 ? wordsOnly : words;
  if (chosen.length === 1) {
    return graphemes(chosen[0]).slice(0, 1).join('').toLocaleUpperCase();
  }
  const first = graphemes(chosen[0])[0] ?? '';
  const last = graphemes(chosen[chosen.length - 1])[0] ?? '';
  return `${first}${last}`.toLocaleUpperCase();
}
