/**
 * Gera a entrada de um operador para SUPER_ADMIN_USERS (formato `email:hash`, hash bcrypt em base64url).
 * Uso: npm run super-admin:hash
 * A senha é pedida no terminal sem aparecer na tela (não vai para o histórico do shell). Para automação, sem terminal
 * interativo: duas linhas na entrada padrão (e-mail e senha). Nada é gravado em arquivo: copie a linha impressa para
 * o ambiente (wrangler secret / .env.local), juntando várias entradas com vírgula.
 */
import bcrypt from "bcryptjs";
import readline from "node:readline";

const MIN = 12;
const MAX = 72;

function readAllLines() {
  return new Promise((resolve) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => (data += chunk));
    process.stdin.on("end", () => resolve(data.split(/\r?\n/)));
  });
}

function ask(question, hidden) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      rl._writeToOutput = (text) => {
        if (text.includes(question)) process.stdout.write(text);
      };
    }
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write("\n");
      resolve(answer);
    });
  });
}

function encode(hash) {
  return Buffer.from(hash, "utf8").toString("base64url");
}

async function main() {
  let email;
  let password;
  if (process.stdin.isTTY) {
    email = await ask("E-mail do operador: ", false);
    password = await ask(`Senha (${MIN} a ${MAX} caracteres): `, true);
    const again = await ask("Repita a senha: ", true);
    if (again !== password) throw new Error("As senhas não conferem.");
  } else {
    [email = "", password = ""] = await readAllLines();
  }

  email = email.trim().toLowerCase();
  if (!/^[^\s@:,]+@[^\s@:,]+\.[^\s@:,]+$/.test(email)) throw new Error("E-mail inválido.");
  if (password.length < MIN) throw new Error(`A senha precisa ter no mínimo ${MIN} caracteres.`);
  if (Buffer.byteLength(password, "utf8") > MAX) throw new Error(`A senha pode ter no máximo ${MAX} bytes (limite do bcrypt).`);

  const hash = await bcrypt.hash(password, 12);
  console.log(`${email}:${encode(hash)}`);
}

main().catch((error) => {
  console.error(`Erro: ${error.message}`);
  process.exit(1);
});
