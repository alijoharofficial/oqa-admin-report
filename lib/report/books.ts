import type { BookKind } from './types';

export interface BookUnit {
  id: number;
  title: string;
  /** Last verse (Quran) or page range (books). */
  first: number;
  last: number;
}

export interface BookDef {
  kind: BookKind;
  title: string;
  /** "Surah" or "Lesson". */
  unitWord: string;
  /** "Verses" or "Pages". */
  rangeWord: string;
  /** "verse" or "page". */
  pointWord: string;
  units: BookUnit[];
}

const surahs: [number, string, number][] = [
  [1, 'Al-Fatihah', 7], [78, 'An-Naba', 40], [79, 'An-Naziat', 46], [80, 'Abasa', 42],
  [81, 'At-Takwir', 29], [82, 'Al-Infitar', 19], [83, 'Al-Mutaffifin', 36], [84, 'Al-Inshiqaq', 25],
  [85, 'Al-Buruj', 22], [86, 'At-Tariq', 17], [87, 'Al-Ala', 19], [88, 'Al-Ghashiyah', 26],
  [89, 'Al-Fajr', 30], [90, 'Al-Balad', 20], [91, 'Ash-Shams', 15], [92, 'Al-Layl', 21],
  [93, 'Ad-Duha', 11], [94, 'Ash-Sharh', 8], [95, 'At-Tin', 8], [96, 'Al-Alaq', 19],
  [97, 'Al-Qadr', 5], [98, 'Al-Bayyinah', 8], [99, 'Az-Zalzalah', 8], [100, 'Al-Adiyat', 11],
  [101, 'Al-Qariah', 11], [102, 'At-Takathur', 8], [103, 'Al-Asr', 3], [104, 'Al-Humazah', 9],
  [105, 'Al-Fil', 5], [106, 'Quraysh', 4], [107, "Al-Ma'un", 7], [108, 'Al-Kawthar', 3],
  [109, 'Al-Kafirun', 6], [110, 'An-Nasr', 3], [111, 'Al-Masad', 5], [112, 'Al-Ikhlas', 4],
  [113, 'Al-Falaq', 5], [114, 'An-Nas', 6],
];

/** Builds lessons with consecutive page ranges from [title, pageCount] pairs. */
function lessons(list: [string, number][]): BookUnit[] {
  let page = 1;
  return list.map(([title, count], i) => {
    const unit = { id: i + 1, title, first: page, last: page + count - 1 };
    page += count;
    return unit;
  });
}

export const books: Record<BookKind, BookDef> = {
  quran: {
    kind: 'quran',
    title: 'Quran',
    unitWord: 'Surah',
    rangeWord: 'Verses',
    pointWord: 'verse',
    units: surahs.map(([id, title, verses]) => ({ id, title, first: 1, last: verses })),
  },
  foundation: {
    kind: 'foundation',
    title: 'Foundation book',
    unitWord: 'Lesson',
    rangeWord: 'Pages',
    pointWord: 'page',
    units: lessons([
      ['Importance of Quran', 4], ['Arabic letters', 4], ['Letter shapes', 4], ['Joined letters', 4],
      ['Short vowels (Fathah)', 3], ['Short vowels (Kasrah)', 3], ['Short vowels (Dammah)', 3],
      ['Tanween', 4], ['Long vowels', 4], ['Sukoon', 3], ['Shaddah', 3], ['Madd letters', 4],
      ['Leen letters', 3], ['Noon and Meem rules', 4], ['Qalqalah', 3], ['Stopping rules', 4],
      ['Heavy and light letters', 3], ['Reading practice', 5], ['Review and test', 4],
    ]),
  },
  fundamentals: {
    kind: 'fundamentals',
    title: 'Fundamentals of Islam',
    unitWord: 'Lesson',
    rangeWord: 'Pages',
    pointWord: 'page',
    units: lessons([
      ['Importance of Islam and Faith', 3], ['Belief in Allah', 3], ['Belief in the Angels', 3],
      ['Belief in the Books', 3], ['Belief in the Messengers', 3], ['Belief in the Last Day', 3],
      ['Belief in Destiny', 3], ['The Five Pillars', 3], ['Shahadah', 2], ['Salah', 4],
      ['Wudu', 3], ['Zakah', 2], ['Fasting', 3], ['Hajj', 3], ['Good manners', 3], ['Review', 2],
    ]),
  },
  duas: {
    kind: 'duas',
    title: 'Importance of Duas',
    unitWord: 'Lesson',
    rangeWord: 'Pages',
    pointWord: 'page',
    units: lessons([
      ['What is dua', 2], ['Morning duas', 3], ['Evening duas', 3], ['Before eating', 2],
      ['After eating', 2], ['Before sleeping', 2], ['Waking up', 2], ['Entering the home', 2],
      ['Leaving the home', 2], ['Travelling', 3], ['For parents', 2], ['Review', 2],
    ]),
  },
  arabic: {
    kind: 'arabic',
    title: 'Arabic Learning',
    unitWord: 'Lesson',
    rangeWord: 'Pages',
    pointWord: 'page',
    units: lessons([
      ['Greetings', 3], ['Family words', 3], ['Numbers 1 to 10', 3], ['Colours', 3],
      ['At home', 3], ['At school', 3], ['Food and drink', 3], ['Days of the week', 3],
      ['Simple sentences', 4], ['Review', 3],
    ]),
  },
};

export function findUnit(kind: BookKind, id: number): BookUnit | undefined {
  return books[kind].units.find((u) => u.id === id);
}

/** "Lesson 3 · Letter shapes" or "Surah 78 · An-Naba". */
export function unitLabel(kind: BookKind, id: number): string {
  const def = books[kind];
  const unit = findUnit(kind, id);
  if (kind === 'quran') return unit ? `${def.unitWord} ${id} · ${unit.title}` : `${def.unitWord} ${id}`;
  return unit ? `${def.unitWord} ${id} of ${def.units.length} · ${unit.title}` : `${def.unitWord} ${id}`;
}
