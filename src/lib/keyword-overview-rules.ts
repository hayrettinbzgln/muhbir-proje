/** Takip'in "Kelimeler" sekmesi: get_keyword_overview yanıtını okuma ve ekran kuralları. */

export type OverviewArticle = { id: string; title: string; url: string; sourceName: string; isRead: boolean };
export type OverviewItem = { keywordId: string; term: string; count: number; articles: OverviewArticle[] };

type Row = { keyword_id: string; term: string; article_count: number; articles: unknown };

function toArticle(value: unknown): OverviewArticle[] {
  if (typeof value !== 'object' || value === null) return [];
  const a = value as Record<string, unknown>;
  if (typeof a.id !== 'string' || typeof a.title !== 'string' || typeof a.url !== 'string') return [];
  return [
    {
      id: a.id,
      title: a.title,
      url: a.url,
      sourceName: typeof a.source_name === 'string' ? a.source_name : '',
      isRead: a.is_read === true,
    },
  ];
}

export function parseOverview(rows: readonly Row[]): OverviewItem[] {
  return rows.map((row) => ({
    keywordId: row.keyword_id,
    term: row.term,
    count: row.article_count,
    articles: Array.isArray(row.articles) ? row.articles.flatMap(toArticle) : [],
  }));
}

export type TakipTab = 'keywords' | 'sources' | 'all';

/** Seçim yapılmadıysa açılan sekme: Kelimeler; hiç kelime yok ama site varsa Tümü. */
export function defaultTab(counts: { sources: number; keywords: number } | null): TakipTab {
  return counts && counts.keywords === 0 && counts.sources > 0 ? 'all' : 'keywords';
}

/** Büyük rakamın boyu: çok haneli sayı da sütununa sığar. */
export function countSize(count: number): { fontSize: number; lineHeight: number; letterSpacing: number } {
  const digits = String(count).length;
  if (digits <= 2) return { fontSize: 66, lineHeight: 58, letterSpacing: -3 };
  if (digits === 3) return { fontSize: 46, lineHeight: 46, letterSpacing: -2 };
  return { fontSize: 32, lineHeight: 36, letterSpacing: -1 };
}
