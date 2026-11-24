/**
 * Gera o par de chaves VAPID do push do app do entregador e grava no .env.local (a chave privada NÃO é impressa).
 * Uso: npm run push:keys. Só cria se ainda não existirem. Em produção, cadastre as mesmas chaves como secrets do
 * Worker: npx wrangler secret put VAPID_PRIVATE_KEY (e VAPID_PUBLIC_KEY) com os valores do .env.local.
 */
import { generateKeyPairSync } from "node:crypto";
import fs from "node:fs";

const file = ".env.local";
const current = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
if (/^VAPID_PRIVATE_KEY=.+/m.test(current)) {
  console.log("Já existem chaves VAPID no .env.local. Nada foi alterado.");
  process.exit(0);
}
const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const pub = publicKey.export({ format: "jwk" });
const priv = privateKey.export({ format: "jwk" });
// Chave pública no formato "uncompressed point" (0x04 + X + Y), em base64url, como o navegador espera.
const publicKeyB64 = Buffer.concat([Buffer.from([4]), Buffer.from(pub.x, "base64url"), Buffer.from(pub.y, "base64url")]).toString("base64url");
const prefix = current.length > 0 && !current.endsWith("\n") ? "\n" : "";
fs.appendFileSync(file, `${prefix}VAPID_PUBLIC_KEY=${publicKeyB64}\nVAPID_PRIVATE_KEY=${priv.d}\nVAPID_SUBJECT=mailto:contato@passaporteburguer.com.br\n`);
console.log("Chaves VAPID gravadas no .env.local.");
