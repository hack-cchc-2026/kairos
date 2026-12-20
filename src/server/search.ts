import { and, desc, eq, asc, sql, type SQL } from "drizzle-orm";
import { db } from "./db";
import { attachmentPages, attachments } from "./schema";

function matches(conversationId: string, query: SQL) {
  return db
    .select({
      attachmentId: attachmentPages.attachmentId,
      name: attachments.name,
      page: attachmentPages.page,
      excerpt: sql<string>`ts_headline('spanish', ${attachmentPages.text}, ${query}, 'StartSel="", StopSel="", MaxWords=40, MinWords=15, MaxFragments=1')`,
    })
    .from(attachmentPages)
    .innerJoin(attachments, eq(attachments.id, attachmentPages.attachmentId))
    .where(
      and(
        eq(attachments.conversationId, conversationId),
        sql`${attachmentPages.search} @@ ${query}`,
      ),
    )
    .orderBy(
      desc(sql`ts_rank(${attachmentPages.search}, ${query})`),
      asc(attachmentPages.page),
    )
    .limit(5);
}

// Spanish full-text search over one conversation's attachment pages.
// Pages with every word come first. Otherwise any word counts, ranked by relevance.
export async function searchPages(conversationId: string, text: string) {
  const every = await matches(
    conversationId,
    sql`websearch_to_tsquery('spanish', ${text})`,
  );
  if (every.length) return every;
  return matches(
    conversationId,
    sql`(select string_agg(quote_literal(lexeme), ' | ')::tsquery from unnest(tsvector_to_array(to_tsvector('spanish', ${text}))) as lexeme)`,
  );
}
