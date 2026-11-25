/**
 * Ficha técnica com produto como componente (combo usa a ficha do lanche): product_recipes.component_product_id,
 * ingredient_id passa a ser opcional (exatamente um dos dois). Idempotente. Requer `db:migrate-inventory` antes.
 * Uso: npm run db:migrate-recipe-components
 */
import { neon } from "@neondatabase/serverless";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definida.");
  const sql = neon(url);

  await sql`ALTER TABLE product_recipes ADD COLUMN IF NOT EXISTS component_product_id uuid REFERENCES products(id) ON DELETE CASCADE`;
  await sql`ALTER TABLE product_recipes ALTER COLUMN ingredient_id DROP NOT NULL`;
  await sql`
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'product_recipes_line_kind_chk') THEN
        ALTER TABLE product_recipes ADD CONSTRAINT product_recipes_line_kind_chk
          CHECK ((ingredient_id IS NOT NULL) <> (component_product_id IS NOT NULL));
      END IF;
    END $$`;
  await sql`CREATE INDEX IF NOT EXISTS product_recipes_component_idx ON product_recipes (component_product_id)`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS product_recipes_product_comp_uq ON product_recipes (product_id, component_product_id) WHERE product_id IS NOT NULL AND component_product_id IS NOT NULL`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS product_recipes_addon_comp_uq ON product_recipes (addon_id, component_product_id) WHERE addon_id IS NOT NULL AND component_product_id IS NOT NULL`;

  console.log("recipe-components ok.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
