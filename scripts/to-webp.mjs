/*
 * Converte todas as imagens de public/ (png, jpg, jpeg, gif, tiff, avif, heic*, bmp) para .webp.
 *
 * Uso:
 *   npm run img:webp                      # converte tudo em public/, mantém os originais
 *   npm run img:webp -- public/lanches    # só uma pasta
 *   npm run img:webp -- --delete          # apaga o original depois de converter (`npm run img:webp --delete` também funciona)
 *   npm run img:webp -- --quality 80 --max 800 --force
 *
 * Opções:
 *   --quality N   qualidade WebP 1-100 (padrão 80)
 *   --max N       reduz para no máximo N px no lado maior (nunca amplia; padrão: não redimensiona)
 *   --delete      remove o arquivo original após converter
 *   --force       reconverte mesmo se o .webp já existir e estiver atualizado
 *
 * O arquivo og-image.jpg é ignorado de propósito (KEEP_ORIGINAL): o WhatsApp/Meta exige JPG/PNG.
 * Para qualquer outro .png/.jpg referenciado no código, atualize o caminho ao usar --delete.
 */
import { readdir, stat, unlink } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const EXT = new Set([".png", ".jpg", ".jpeg", ".jfif", ".gif", ".tif", ".tiff", ".avif", ".bmp", ".heic", ".heif"]);

/* Arquivos que PRECISAM continuar no formato original (o WhatsApp/Meta e as prévias de link não aceitam WebP).
   Nunca são convertidos nem apagados, nem com --delete. */
const KEEP_ORIGINAL = new Set(["og-image.jpg"]);

const args = process.argv.slice(2);
/* `npm run img:webp --delete` (sem o `--` extra) NÃO repassa a flag ao script: o npm a consome e só a expõe
   como variável npm_config_*. Por isso as opções também são lidas de lá. */
const npmFlag = (name) => {
  const v = process.env[`npm_config_${name}`];
  return v !== undefined && v !== "" && v !== "false";
};
const flag = (name) => args.includes(`--${name}`) || npmFlag(name);
const value = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  if (i >= 0 && args[i + 1]) return Number(args[i + 1]);
  const env = Number(process.env[`npm_config_${name}`]);
  return Number.isFinite(env) && env > 0 ? env : fallback;
};
const valueArgs = new Set(["--quality", "--max"]);
const target = args.find((a, i) => !a.startsWith("--") && !valueArgs.has(args[i - 1])) ?? "public";

const quality = value("quality", 80);
const max = value("max", 0);
const del = flag("delete");
const force = flag("force");

async function* walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else yield full;
  }
}

const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
let converted = 0, skipped = 0, failed = 0, before = 0, after = 0;

for await (const file of walk(path.resolve(target))) {
  if (!EXT.has(path.extname(file).toLowerCase())) continue;
  if (KEEP_ORIGINAL.has(path.basename(file))) continue;
  const out = file.replace(/\.[^.]+$/, ".webp");
  const rel = path.relative(process.cwd(), file);
  try {
    const src = await stat(file);
    const dst = await stat(out).catch(() => null);
    if (dst && dst.mtimeMs >= src.mtimeMs && !force) {
      skipped++;
      if (del) await unlink(file);
      continue;
    }
    let img = sharp(file, { animated: true }).rotate();
    if (max) img = img.resize({ width: max, height: max, fit: "inside", withoutEnlargement: true });
    await img.webp({ quality, effort: 5 }).toFile(out);
    const size = (await stat(out)).size;
    before += src.size;
    after += size;
    converted++;
    console.log(`✔ ${rel}  ${kb(src.size)} → ${kb(size)}`);
    if (del) await unlink(file);
  } catch (err) {
    failed++;
    console.error(`✖ ${rel}: ${err.message}`);
  }
}

console.log(`\n${converted} convertida(s), ${skipped} já atualizada(s), ${failed} com erro.`);
if (converted) console.log(`Total: ${kb(before)} → ${kb(after)}`);
if (failed) process.exitCode = 1;
