#!/usr/bin/env node
/**
 * Agente de impressão Brasko.
 *
 * Fica rodando no computador da impressora (Windows), pergunta ao sistema a cada poucos segundos se há comandas
 * para imprimir e as envia à impressora térmica (qualquer marca ESC/POS: Elgin, Epson, Bematech...), por USB
 * (impressora instalada no Windows) ou por rede (IP, porta 9100). Não depende do navegador.
 *
 *   node agente-impressao.mjs --install     instala (configura, liga com o Windows e inicia)
 *   node agente-impressao.mjs --setup       só refaz a configuração
 *   node agente-impressao.mjs --test        imprime uma comanda de teste direto na impressora (sem o sistema)
 *   node agente-impressao.mjs --uninstall   tira do início do Windows
 *   node agente-impressao.mjs               roda (é o que o Windows executa sozinho)
 */
import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import readline from "node:readline/promises";
import { fileURLToPath } from "node:url";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(DIR, "agente-impressao.mjs");
const CONFIG_PATH = path.join(DIR, "config.json");
const LOG_PATH = path.join(DIR, "agente.log");
const DEFAULT_URL = "https://app.usebrasko.com.br";
const STARTUP_DIR = path.join(process.env.APPDATA ?? "", "Microsoft", "Windows", "Start Menu", "Programs", "Startup");
const STARTUP_FILE = path.join(STARTUP_DIR, "BraskoImpressao.vbs");
/* Nome antigo da inicialização: apagado ao instalar/remover, para o agente não ligar duas vezes. */
const LEGACY_STARTUP_FILE = path.join(STARTUP_DIR, ["Passa", "porteImpressao.vbs"].join(""));

const nodeMajor = Number(process.versions.node.split(".")[0]);
if (nodeMajor < 18) {
  console.error(`Node.js ${process.versions.node} é antigo demais. Instale a versão LTS em https://nodejs.org`);
  process.exit(1);
}

/* ------------------------------------------------------------------ */
/* Log                                                                 */
/* ------------------------------------------------------------------ */

function log(message) {
  const line = `${new Date().toLocaleString("pt-BR")}  ${message}`;
  console.log(line);
  try {
    if (existsSync(LOG_PATH) && statSync(LOG_PATH).size > 1_000_000) renameSync(LOG_PATH, `${LOG_PATH}.antigo`);
    appendFileSync(LOG_PATH, `${line}\n`);
  } catch {
    /* sem log em arquivo: segue só no console */
  }
}

/* ------------------------------------------------------------------ */
/* Impressão                                                           */
/* ------------------------------------------------------------------ */

/** Envia bytes crus (RAW) a uma impressora instalada no Windows, pelo spooler. Funciona com qualquer driver. */
const RAW_PRINT_PS1 = String.raw`param([string]$Printer, [string]$File)
$ErrorActionPreference = "Stop"
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class RawPrinter {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public class DOCINFOW {
    [MarshalAs(UnmanagedType.LPWStr)] public string pDocName;
    [MarshalAs(UnmanagedType.LPWStr)] public string pOutputFile;
    [MarshalAs(UnmanagedType.LPWStr)] public string pDataType;
  }
  [DllImport("winspool.drv", EntryPoint = "OpenPrinterW", SetLastError = true, CharSet = CharSet.Unicode)]
  public static extern bool OpenPrinter(string name, out IntPtr h, IntPtr defaults);
  [DllImport("winspool.drv", SetLastError = true)] public static extern bool ClosePrinter(IntPtr h);
  [DllImport("winspool.drv", EntryPoint = "StartDocPrinterW", SetLastError = true, CharSet = CharSet.Unicode)]
  public static extern int StartDocPrinter(IntPtr h, int level, [In] DOCINFOW di);
  [DllImport("winspool.drv", SetLastError = true)] public static extern bool EndDocPrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] public static extern bool StartPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] public static extern bool EndPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)]
  public static extern bool WritePrinter(IntPtr h, byte[] data, int count, out int written);

  public static void Send(string printer, byte[] data) {
    IntPtr h;
    if (!OpenPrinter(printer, out h, IntPtr.Zero)) throw new Exception("Nao foi possivel abrir a impressora '" + printer + "' (erro " + Marshal.GetLastWin32Error() + ").");
    try {
      DOCINFOW di = new DOCINFOW();
      di.pDocName = "Comanda";
      di.pDataType = "RAW";
      if (StartDocPrinter(h, 1, di) == 0) throw new Exception("Falha ao iniciar o documento (erro " + Marshal.GetLastWin32Error() + ").");
      try {
        if (!StartPagePrinter(h)) throw new Exception("Falha ao iniciar a pagina (erro " + Marshal.GetLastWin32Error() + ").");
        int written;
        if (!WritePrinter(h, data, data.Length, out written) || written != data.Length) throw new Exception("Falha ao enviar os dados a impressora (erro " + Marshal.GetLastWin32Error() + ").");
        EndPagePrinter(h);
      } finally { EndDocPrinter(h); }
    } finally { ClosePrinter(h); }
  }
}
"@
try {
  [RawPrinter]::Send($Printer, [System.IO.File]::ReadAllBytes($File))
} catch {
  $m = $_.Exception.Message
  if ($_.Exception.InnerException) { $m = $_.Exception.InnerException.Message }
  [Console]::Error.WriteLine(($m -replace "[
]+", " "))
  exit 1
}
`;

const PS1_PATH = path.join(os.tmpdir(), "brasko-raw-print.ps1");

function printWindows(printerName, bytes) {
  return new Promise((resolve, reject) => {
    writeFileSync(PS1_PATH, RAW_PRINT_PS1, "ascii");
    const tmp = path.join(os.tmpdir(), `brasko-comanda-${Date.now()}-${Math.random().toString(16).slice(2)}.bin`);
    writeFileSync(tmp, bytes);
    const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", PS1_PATH, "-Printer", printerName, "-File", tmp], {
      windowsHide: true,
    });
    let stderr = "";
    child.stderr.on("data", (d) => (stderr += d));
    const timer = setTimeout(() => child.kill(), 30_000);
    child.on("error", (e) => {
      clearTimeout(timer);
      cleanup(tmp);
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      cleanup(tmp);
      if (code === 0) resolve();
      else reject(new Error((stderr.split("\n").find((l) => l.trim()) ?? `PowerShell terminou com código ${code}`).trim().slice(0, 300)));
    });
  });
}

function cleanup(file) {
  try {
    unlinkSync(file);
  } catch {
    /* já removido */
  }
}

/** Envia bytes crus a uma impressora de rede (IP:porta, normalmente 9100). */
function printNetwork(host, port, bytes) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host, port, timeout: 10_000 });
    socket.on("connect", () => socket.end(Buffer.from(bytes)));
    socket.on("close", (hadError) => (hadError ? undefined : resolve()));
    socket.on("timeout", () => {
      socket.destroy();
      reject(new Error(`Impressora ${host}:${port} não respondeu.`));
    });
    socket.on("error", (e) => reject(new Error(`Impressora ${host}:${port}: ${e.message}`)));
  });
}

function sendToPrinter(config, bytes) {
  const p = config.printer ?? {};
  if (p.mode === "network") return printNetwork(p.host, Number(p.port) || 9100, bytes);
  if (p.mode === "windows") return printWindows(p.name, bytes);
  return Promise.reject(new Error("Impressora não configurada. Rode instalar.bat de novo."));
}

function listWindowsPrinters() {
  const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "Get-Printer | Select-Object -ExpandProperty Name"], { encoding: "utf8", windowsHide: true });
  return (r.stdout ?? "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
}

/** Comanda de teste local (não passa pelo sistema): confere a ligação e os acentos (página 850). */
function localTestPage() {
  const accents = { ç: 0x87, ã: 0xc6, á: 0xa0, é: 0x82, í: 0xa1, ó: 0xa2, ú: 0xa3, â: 0x83, ê: 0x88, ô: 0x93, õ: 0xe4, Ç: 0x80, Ã: 0xc7 };
  const encode = (text) => [...text].map((c) => (accents[c] !== undefined ? accents[c] : c.charCodeAt(0) < 0x7f ? c.charCodeAt(0) : 0x3f));
  const out = [0x1b, 0x40, 0x1b, 0x74, 2, 0x1b, 0x61, 1, 0x1b, 0x45, 1, ...encode("TESTE DO AGENTE\n"), 0x1b, 0x45, 0, ...encode("Brasko\nAcentos: ação pão café ÇÃO\nSe você leu isso, está tudo certo!\n\n\n\n"), 0x1d, 0x56, 0x42, 0x00];
  return Uint8Array.from(out);
}

/* ------------------------------------------------------------------ */
/* Configuração e instalação                                           */
/* ------------------------------------------------------------------ */

function loadConfig() {
  try {
    return JSON.parse(readFileSync(CONFIG_PATH, "utf8"));
  } catch {
    return null;
  }
}

async function setup() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const ask = async (question, fallback = "") => ((await rl.question(fallback ? `${question} [${fallback}]: ` : `${question}: `)).trim() || fallback);
  const current = loadConfig() ?? {};
  console.log("\n=== Configuração do agente de impressão ===\n");

  const serverUrl = (await ask("Endereço do sistema", current.serverUrl ?? DEFAULT_URL)).replace(/\/+$/, "");
  const key = await ask("Chave do agente (gerada em Config > Impressão no painel)", current.key ?? "");
  if (!/^pba_[A-Za-z0-9_-]{20,}$/.test(key)) {
    rl.close();
    throw new Error("A chave parece inválida. Ela começa com pba_. Gere uma nova no painel e cole inteira.");
  }

  console.log("\nComo a impressora está ligada?\n  1) USB (instalada no Windows)\n  2) Rede / Wi-Fi (pelo IP)");
  const mode = (await ask("Escolha 1 ou 2", current.printer?.mode === "network" ? "2" : "1")) === "2" ? "network" : "windows";
  let printer;
  if (mode === "windows") {
    const names = listWindowsPrinters();
    if (names.length === 0) {
      rl.close();
      throw new Error("Nenhuma impressora encontrada no Windows. Instale o driver da impressora e tente de novo.");
    }
    console.log("\nImpressoras encontradas:");
    names.forEach((n, i) => console.log(`  ${i + 1}) ${n}`));
    const guess = Math.max(0, names.findIndex((n) => /elgin|epson|bematech|daruma|tanca|térmica|termica|pos|thermal/i.test(n))) + 1;
    const choice = Number(await ask("Número da impressora de comandas", String(guess)));
    const name = names[choice - 1];
    if (!name) {
      rl.close();
      throw new Error("Número inválido.");
    }
    printer = { mode: "windows", name };
  } else {
    const host = await ask("IP da impressora (ex.: 192.168.0.50)", current.printer?.host ?? "");
    const port = Number(await ask("Porta", String(current.printer?.port ?? 9100)));
    if (!host) {
      rl.close();
      throw new Error("Informe o IP da impressora.");
    }
    printer = { mode: "network", host, port };
  }

  const config = { serverUrl, key, printer };
  writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2));
  console.log("\nConfiguração salva.");

  if ((await ask("Imprimir uma comanda de teste agora? (s/n)", "s")).toLowerCase().startsWith("s")) {
    try {
      await sendToPrinter(config, localTestPage());
      console.log("Teste enviado. Saiu papel? Se as letras acentuadas saírem trocadas, avise para ajustar a página de código no painel.");
    } catch (error) {
      console.log(`Não consegui imprimir o teste: ${error.message}`);
    }
  }
  rl.close();
  return config;
}

function installStartup() {
  if (process.platform !== "win32") return console.log("Início automático só é configurado no Windows.");
  mkdirSync(STARTUP_DIR, { recursive: true });
  const q = (s) => s.replace(/"/g, '""');
  const vbs = [
    'Set sh = CreateObject("WScript.Shell")',
    `sh.CurrentDirectory = "${q(DIR)}"`,
    `sh.Run """${q(process.execPath)}"" ""${q(SCRIPT)}""", 0, False`,
    "",
  ].join("\r\n");
  if (existsSync(LEGACY_STARTUP_FILE)) unlinkSync(LEGACY_STARTUP_FILE);
  writeFileSync(STARTUP_FILE, vbs, "ascii");
  console.log("O agente vai iniciar sozinho toda vez que o Windows ligar.");
}

function startDetached() {
  const child = spawn(process.execPath, [SCRIPT], { cwd: DIR, detached: true, stdio: "ignore", windowsHide: true });
  child.unref();
  console.log("Agente iniciado em segundo plano. Pode fechar esta janela.");
}

/* ------------------------------------------------------------------ */
/* Laço principal                                                      */
/* ------------------------------------------------------------------ */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(config, pathname, init = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    return await fetch(`${config.serverUrl}${pathname}`, {
      ...init,
      signal: controller.signal,
      headers: { Authorization: `Bearer ${config.key}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
    });
  } finally {
    clearTimeout(timer);
  }
}

/** Comandas já impressas nesta execução: se o aviso ao sistema falhar e ele reenviar, não imprime em dobro. */
const printedIds = new Set();

async function report(config, id, ok, error) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await api(config, `/api/print-agent/jobs/${id}/result`, { method: "POST", body: JSON.stringify({ ok, error: error ?? null }) });
      if (res.ok || res.status === 404) return;
    } catch {
      /* tenta de novo */
    }
    await sleep(1500 * attempt);
  }
  log(`Não consegui avisar o sistema sobre a comanda ${id}.`);
}

async function handleJob(config, job) {
  if (printedIds.has(job.id)) {
    await report(config, job.id, true, null);
    return;
  }
  try {
    const bytes = Buffer.from(job.payload, "base64");
    for (let i = 0; i < Math.max(1, Number(job.copies) || 1); i++) await sendToPrinter(config, bytes);
    printedIds.add(job.id);
    if (printedIds.size > 500) printedIds.delete(printedIds.values().next().value);
    log(`Comanda ${job.id.slice(0, 8)} impressa.`);
    await report(config, job.id, true, null);
  } catch (error) {
    log(`FALHA ao imprimir a comanda ${job.id.slice(0, 8)}: ${error.message}`);
    await report(config, job.id, false, error.message);
  }
}

async function run() {
  const config = loadConfig();
  if (!config?.key || !config?.printer) {
    console.error("Agente não configurado. Dê dois cliques em instalar.bat.");
    process.exit(1);
  }
  log(`Agente iniciado. Sistema: ${config.serverUrl} | Impressora: ${config.printer.mode === "network" ? `${config.printer.host}:${config.printer.port}` : config.printer.name}`);

  let failures = 0;
  for (;;) {
    let waitMs = 4000;
    try {
      const res = await api(config, "/api/print-agent/jobs");
      if (res.status === 401) {
        log("Chave recusada pelo sistema. Gere uma chave nova no painel e rode instalar.bat de novo.");
        waitMs = 60_000;
      } else if (!res.ok) {
        throw new Error(`Sistema respondeu ${res.status}`);
      } else {
        failures = 0;
        const data = await res.json();
        const jobs = Array.isArray(data.jobs) ? data.jobs : [];
        for (const job of jobs) await handleJob(config, job);
        waitMs = Math.max(2, Math.min(300, Number(data.pollSeconds) || 4)) * 1000;
        if (jobs.length > 0) waitMs = 500; // tem mais fila? consulta logo
      }
    } catch (error) {
      failures += 1;
      waitMs = Math.min(60_000, 5000 * failures);
      if (failures === 1 || failures % 10 === 0) log(`Sem conexão com o sistema (${error.message}). Tentando de novo.`);
    }
    await sleep(waitMs);
  }
}

/* ------------------------------------------------------------------ */
/* Entrada                                                             */
/* ------------------------------------------------------------------ */

const arg = process.argv[2];
try {
  if (arg === "--install") {
    await setup();
    installStartup();
    startDetached();
  } else if (arg === "--setup") {
    await setup();
  } else if (arg === "--test") {
    const config = loadConfig();
    if (!config) throw new Error("Rode instalar.bat primeiro.");
    await sendToPrinter(config, localTestPage());
    console.log("Teste enviado.");
  } else if (arg === "--uninstall") {
    if (existsSync(LEGACY_STARTUP_FILE)) unlinkSync(LEGACY_STARTUP_FILE);
    try {
      unlinkSync(STARTUP_FILE);
      console.log("Removido do início do Windows. Se o agente estiver rodando, encerre-o pelo Gerenciador de Tarefas (node.exe).");
    } catch {
      console.log("Não estava instalado no início do Windows.");
    }
  } else {
    await run();
  }
} catch (error) {
  console.error(`\nErro: ${error.message}`);
  process.exit(1);
}
