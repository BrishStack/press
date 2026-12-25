/** Gives each heading its id as GitHub does, so that a link works in both places. No id is given twice. */
export function createSlugger(): (text: string) => string {
  const taken = new Map<string, number>();
  return (text) => {
    const slug =
      text
        .normalize('NFC')
        .toLowerCase()
        .replace(/[^\p{Alphabetic}\p{M}\p{Nd}\p{Pc}\- ]/gu, '')
        .replaceAll(' ', '-') || 'section'; // GitHub gives an empty one here, which nothing can link to.
    let id = slug;
    let count = taken.get(slug) ?? 0;
    while (taken.has(id)) id = `${slug}-${++count}`;
    taken.set(slug, count);
    taken.set(id, taken.get(id) ?? 0);
    return id;
  };
}
