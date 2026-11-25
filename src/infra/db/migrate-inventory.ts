/**
 * Estoque permanente: insumos, fichas técnicas, kardex, de-para de fornecedor e NF-e importadas (idempotente).
 * Requer `db:migrate-finance` antes (usa chart_of_accounts). Uso: npm run db:migrate-inventory
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);

  await sql`
    CREATE TABLE IF NOT EXISTS ingredients (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      name text NOT NULL,
      sku text,
      base_unit text NOT NULL CHECK (base_unit IN ('G', 'ML', 'UN')),
      current_stock_base_qty integer NOT NULL DEFAULT 0,
      min_stock_base_qty integer NOT NULL DEFAULT 0,
      average_cost_micro bigint NOT NULL DEFAULT 0,
      account_id uuid NOT NULL REFERENCES chart_of_accounts(id) ON DELETE RESTRICT,
      active boolean NOT NULL DEFAULT true,
      created_at timestamptz NOT NULL DEFAULT now()
    )`;
  await sql`CREATE INDEX IF NOT EXISTS ingredients_tenant_idx ON ingredients (tenant_id)`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS ingredients_tenant_name_uq ON ingredients (tenant_id, name)`;

  await sql`
    CREATE TABLE IF NOT EXISTS product_recipes (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      product_id uuid REFERENCES products(id) ON DELETE CASCADE,
      addon_id uuid REFERENCES addons(id) ON DELETE CASCADE,
      ingredient_id uuid NOT NULL REFERENCES ingredients(id) ON DELETE RESTRICT,
      net_qty_base_unit integer NOT NULL CHECK (net_qty_base_unit > 0),
      waste_factor numeric(6,3) NOT NULL DEFAULT 1.000 CHECK (waste_factor >= 1),
      CHECK ((product_id IS NOT NULL) <> (addon_id IS NOT NULL))
    )`;
  await sql`CREATE INDEX IF NOT EXISTS product_recipes_tenant_idx ON product_recipes (tenant_id)`;
  await sql`CREATE INDEX IF NOT EXISTS product_recipes_product_idx ON product_recipes (product_id)`;
  await sql`CREATE INDEX IF NOT EXISTS product_recipes_addon_idx ON product_recipes (addon_id)`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS product_recipes_product_ing_uq ON product_recipes (product_id, ingredient_id) WHERE product_id IS NOT NULL`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS product_recipes_addon_ing_uq ON product_recipes (addon_id, ingredient_id) WHERE addon_id IS NOT NULL`;

  await sql`
    CREATE TABLE IF NOT EXISTS stock_movements (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      ingredient_id uuid NOT NULL REFERENCES ingredients(id) ON DELETE RESTRICT,
      type text NOT NULL,
      qty_base_unit integer NOT NULL,
      unit_cost_micro bigint NOT NULL DEFAULT 0,
      total_cost_cents integer NOT NULL DEFAULT 0,
      source_type text NOT NULL,
      source_id text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS stock_movements_source_uq ON stock_movements (tenant_id, source_type, source_id, ingredient_id)`;
  await sql`CREATE INDEX IF NOT EXISTS stock_movements_tenant_created_idx ON stock_movements (tenant_id, created_at)`;
  await sql`CREATE INDEX IF NOT EXISTS stock_movements_ingredient_idx ON stock_movements (ingredient_id, created_at)`;

  await sql`
    CREATE TABLE IF NOT EXISTS supplier_item_mappings (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      supplier_cnpj text NOT NULL,
      supplier_item_code text NOT NULL,
      supplier_item_name text NOT NULL,
      ingredient_id uuid NOT NULL REFERENCES ingredients(id) ON DELETE CASCADE,
      factor numeric(14,4),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS supplier_item_mappings_uq ON supplier_item_mappings (tenant_id, supplier_cnpj, supplier_item_code)`;

  await sql`
    CREATE TABLE IF NOT EXISTS nfe_imports (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      access_key text NOT NULL,
      number text NOT NULL,
      supplier_cnpj text NOT NULL,
      supplier_name text NOT NULL,
      total_cents integer NOT NULL,
      issued_on text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS nfe_imports_tenant_key_uq ON nfe_imports (tenant_id, access_key)`;

  console.log("inventory ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
