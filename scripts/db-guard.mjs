/**
 * Trava dos comandos de banco por ambiente.
 *
 *   node scripts/db-guard.mjs dev        confere que .env.local NÃO aponta para o banco de produção
 *   node scripts/db-guard.mjs prod       mostra o banco de .env.production.local e exige confirmação digitada
 *   node scripts/db-guard.mjs prod --yes pula a pergunta (uso do CI; o workflow já é protegido pela branch main)
 *
 * Sai com código 1 se algo estiver errado, então `&&` no package.json impede o comando seguinte.
 */
import { existsSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";

const target = process.argv[2];
const assumeYes = process.argv.includes("--yes") || process.env.CI === "true";

function readVar(file, name) {
  if (!existsSync(file)) return undefined;
  const line = readFileSync(file, "utf8")
    .split(/\r?\n/)
    .find((l) => l.startsWith(`${name}=`));
  return line?.slice(name.length + 1).trim().replace(/^["']|["']$/g, "") || undefined;
}

function hostOf(url) {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return undefined;
  }
}

if (target === "dev") {
  const devUrl = readVar(".env.local", "DATABASE_URL");
  if (!devUrl) {
    console.error("DATABASE_URL não encontrada em .env.local.");
    process.exit(1);
  }
  if (readVar(".env.local", "APP_ENV") === "production") {
    console.error("ABORTADO: .env.local está com APP_ENV=production.");
    process.exit(1);
  }
  const prodHost = hostOf(readVar(".env.production.local", "DATABASE_URL"));
  if (prodHost && prodHost === hostOf(devUrl)) {
    console.error(`ABORTADO: .env.local aponta para o banco de PRODUÇÃO (${prodHost}).`);
    process.exit(1);
  }
  console.log(`Banco de desenvolvimento: ${hostOf(devUrl)}`);
} else if (target === "prod") {
  const prodUrl = readVar(".env.production.local", "DATABASE_URL");
  if (!prodUrl) {
    console.error("DATABASE_URL não encontrada em .env.production.local.");
    process.exit(1);
  }
  const host = hostOf(prodUrl);
  console.log(`\n⚠️  Você vai alterar o banco de PRODUÇÃO: ${host}`);
  if (!assumeYes) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await rl.question('Digite "PRODUCAO" para continuar: ');
    rl.close();
    if (answer.trim() !== "PRODUCAO") {
      console.error("Cancelado.");
      process.exit(1);
    }
  }
} else {
  console.error("Uso: node scripts/db-guard.mjs <dev|prod> [--yes]");
  process.exit(1);
}
