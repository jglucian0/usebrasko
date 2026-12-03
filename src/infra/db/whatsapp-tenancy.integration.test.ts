/** A migração de isolamento roda sobre o banco ANTIGO (PGlite local): preserva os dados, dá a loja certa e é repetível. */
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

import { whatsappTenancyStatements } from "./whatsapp-tenancy-sql";

const FLAG = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const CUSTOMER = "33333333-3333-4333-8333-333333333333";
const ORDER = "44444444-4444-4444-8444-444444444444";

const pg = new PGlite();
const migrate = async () => {
  for (const statement of whatsappTenancyStatements("passaporteburguer")) await pg.exec(statement);
};
const tenantsOf = async (table: string) =>
  (await pg.query<{ phone: string; tenant_id: string }>(`select phone, tenant_id from ${table} order by phone, tenant_id`)).rows;

beforeAll(async () => {
  await pg.exec(`
    CREATE TABLE tenants (id uuid PRIMARY KEY, slug text NOT NULL);
    CREATE TABLE customers (id uuid PRIMARY KEY, tenant_id uuid NOT NULL);
    CREATE TABLE orders (id uuid PRIMARY KEY, tenant_id uuid NOT NULL);
    CREATE TABLE whatsapp_sessions (phone text PRIMARY KEY, customer_id uuid);
    CREATE TABLE whatsapp_messages (id serial PRIMARY KEY, wamid text UNIQUE, phone text NOT NULL, created_at timestamptz DEFAULT now());
    CREATE TABLE whatsapp_inbox_buffer (id serial PRIMARY KEY, phone text NOT NULL, processed boolean DEFAULT false, received_at timestamptz DEFAULT now());
    CREATE TABLE whatsapp_followups (id serial PRIMARY KEY, phone text NOT NULL, status text NOT NULL, scheduled_for timestamptz DEFAULT now());
    CREATE INDEX whatsapp_messages_phone_idx ON whatsapp_messages (phone, created_at);
    CREATE UNIQUE INDEX whatsapp_followups_pending_uq ON whatsapp_followups (phone) WHERE status = 'PENDING';
    INSERT INTO tenants VALUES ('${FLAG}', 'passaporteburguer'), ('${OTHER}', 'divinoburguer');
    INSERT INTO customers VALUES ('${CUSTOMER}', '${OTHER}');
    INSERT INTO orders VALUES ('${ORDER}', '${OTHER}');
    INSERT INTO whatsapp_sessions VALUES ('5544000000001', NULL), ('5544000000002', '${CUSTOMER}');
    INSERT INTO whatsapp_messages (wamid, phone) VALUES ('a', '5544000000001'), ('b', '5544000000002'), ('notif:${ORDER}:paid', '5544000000001'), ('c', '5544000000009');
    INSERT INTO whatsapp_inbox_buffer (phone) VALUES ('5544000000002');
    INSERT INTO whatsapp_followups (phone, status) VALUES ('5544000000001', 'PENDING');
  `);
  await migrate();
});

describe("migração: loja nas tabelas do WhatsApp", () => {
  it("cada linha recebe a loja certa (cliente, pedido, conversa; o resto é da loja padrão)", async () => {
    expect(await tenantsOf("whatsapp_sessions")).toEqual([
      { phone: "5544000000001", tenant_id: FLAG },
      { phone: "5544000000002", tenant_id: OTHER },
    ]);
    const messages = (await pg.query<{ wamid: string; tenant_id: string }>("select wamid, tenant_id from whatsapp_messages")).rows;
    expect(Object.fromEntries(messages.map((m) => [m.wamid, m.tenant_id]))).toEqual({ a: FLAG, b: OTHER, [`notif:${ORDER}:paid`]: OTHER, c: FLAG });
    expect(await tenantsOf("whatsapp_inbox_buffer")).toEqual([{ phone: "5544000000002", tenant_id: OTHER }]);
    expect(await tenantsOf("whatsapp_followups")).toEqual([{ phone: "5544000000001", tenant_id: FLAG }]);
  });

  it("pode rodar de novo sem erro nem mudança", async () => {
    await migrate();
    expect(await tenantsOf("whatsapp_sessions")).toHaveLength(2);
  });

  it("o mesmo telefone passa a ter uma conversa e um retorno pendente em CADA loja, nunca dois na mesma", async () => {
    await pg.exec(`INSERT INTO whatsapp_sessions (tenant_id, phone) VALUES ('${OTHER}', '5544000000001')`);
    await pg.exec(`INSERT INTO whatsapp_followups (tenant_id, phone, status) VALUES ('${OTHER}', '5544000000001', 'PENDING')`);
    await expect(pg.exec(`INSERT INTO whatsapp_sessions (tenant_id, phone) VALUES ('${OTHER}', '5544000000001')`)).rejects.toThrow(/duplicate/i);
    await expect(pg.exec(`INSERT INTO whatsapp_followups (tenant_id, phone, status) VALUES ('${FLAG}', '5544000000001', 'PENDING')`)).rejects.toThrow(/duplicate/i);
  });

  it("sem loja não grava; apagar a loja leva os dados dela", async () => {
    await expect(pg.exec(`INSERT INTO whatsapp_messages (phone) VALUES ('5544000000001')`)).rejects.toThrow(/tenant_id/);
    await pg.exec(`DELETE FROM tenants WHERE id = '${OTHER}'`);
    expect((await tenantsOf("whatsapp_sessions")).every((r) => r.tenant_id === FLAG)).toBe(true);
  });

  it("recusa um slug que não é slug (o valor entra no SQL)", () => {
    expect(() => whatsappTenancyStatements("x'; drop table tenants;--")).toThrow(/inválido/);
  });
});
