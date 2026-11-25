import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { getTestDb, resetTestDb } from "./pg-harness";

describe("pg-harness (PGlite + schema do Drizzle)", () => {
  it("sobe o schema real e executa SQL", async () => {
    const { db } = await getTestDb();
    const r = await db.execute(sql`select count(*)::int as n from information_schema.tables where table_name in ('orders','stock_movements','financial_entries')`);
    expect((r as unknown as { rows: { n: number }[] }).rows[0].n).toBe(3);
  }, 60_000);

  it("batch é transacional: falha no meio desfaz tudo", async () => {
    const { db, pg } = await getTestDb();
    await resetTestDb();
    await pg.exec("create table if not exists t_batch (id int primary key)");
    await expect(
      db.batch([db.execute(sql`insert into t_batch values (1)`), db.execute(sql`insert into t_batch values (1)`)]),
    ).rejects.toThrow();
    const r = await pg.query<{ n: number }>("select count(*)::int as n from t_batch");
    expect(r.rows[0].n).toBe(0);
  }, 60_000);
});
