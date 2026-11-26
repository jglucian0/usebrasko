/**
 * Homologação Saipos: dispara TODOS os cenários dos módulos Delivery (1 a 24) e Takeout (1 a 15),
 * com a mesma numeração da planilha, na loja de homologação, e grava o resultado em CSV
 * (uma linha por cenário) para preencher a planilha.
 *
 * Uso:
 *   npm run saipos:homolog                      # roda os 39 cenários
 *   npm run saipos:homolog -- delivery-9 takeout-2   # roda só os informados
 *
 * Variáveis (em .env.local): SAIPOS_PARTNER_ID, SAIPOS_SECRET, SAIPOS_STORE_ID, SAIPOS_API_URL.
 * Opcional: SAIPOS_HOMOLOG_ITEM_CODE e SAIPOS_HOMOLOG_ITEM_PRICE (código PDV e preço do item de teste).
 */
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";

const baseUrl = (process.env.SAIPOS_API_URL || "https://order-api.saipos.com").replace(/\/+$/, "");
const partnerId = process.env.SAIPOS_PARTNER_ID;
const secret = process.env.SAIPOS_SECRET;
const storeId = process.env.SAIPOS_STORE_ID;
if (!partnerId || !secret || !storeId) {
  console.error("Faltam SAIPOS_PARTNER_ID, SAIPOS_SECRET ou SAIPOS_STORE_ID no .env.local.");
  process.exit(1);
}

const ITEM_CODE = process.env.SAIPOS_HOMOLOG_ITEM_CODE || "TESTE";
const ITEM_PRICE = Number(process.env.SAIPOS_HOMOLOG_ITEM_PRICE || "7");
const round2 = (n) => Math.round(n * 100) / 100;

async function getToken() {
  const res = await fetch(`${baseUrl}/auth`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ idPartner: partnerId, secret }),
  });
  const json = await res.json().catch(() => null);
  const token = json?.token ?? json?.access_token ?? json?.accessToken;
  if (!res.ok || !token) throw new Error(`Falha na autenticação (HTTP ${res.status}).`);
  return token;
}

/* ------------------------------------------------------------------ */
/* Montagem do pedido                                                   */
/* ------------------------------------------------------------------ */

const sharedCustomerId = randomUUID();
let seq = Math.floor(Date.now() / 1000) % 100000;

const pay = {
  pix: (amount) => ({ code: "PARTNER_PAYMENT", amount, change_for: 0, complement: "pix", type: "ONLINE" }),
  online: (amount) => ({ code: "PARTNER_PAYMENT", amount, change_for: 0, complement: "cartao", type: "ONLINE" }),
  card: (amount) => ({ code: "CARD", amount, change_for: 0, type: "OFFLINE" }),
  cre: (amount) => ({ code: "CRE", amount, change_for: 0, complement: process.env.SAIPOS_HOMOLOG_CRE_COMPLEMENT ?? "", type: "OFFLINE" }),
  cash: (amount, changeFor = 0) => ({ code: "DIN", amount, change_for: changeFor, type: "OFFLINE" }),
};

function order(mode, over = {}) {
  seq += 1;
  const now = new Date().toISOString();
  const delivery = mode === "DELIVERY";
  const quantity = over.quantity ?? 1;
  const fee = over.deliveryFee ?? (delivery ? 5 : 0);
  const discount = over.discount ?? 0;
  const increase = over.increase ?? 0;
  const scheduled = over.scheduled ?? false;
  const when = scheduled ? new Date(Date.now() + 24 * 60 * 60_000).toISOString() : now;
  const total = round2(ITEM_PRICE * quantity + fee + increase - discount);
  const notes = scheduled
    ? `[Passaporte Burguer] AGENDADO PARA ${when}`
    : (over.notes ?? "[Passaporte Burguer] HOMOLOGACAO");

  const body = {
    order_id: over.orderId ?? randomUUID(),
    display_id: String(seq),
    cod_store: storeId,
    created_at: now,
    notes,
    total_discount: discount,
    ...(increase ? { total_increase: increase } : {}),
    total_amount: total,
    customer: over.customer ?? {
      id: over.customerId ?? randomUUID(),
      name: "Teste Homologacao",
      phone: "44999999999",
      document_number: "12345678909",
    },
    order_method: delivery
      ? { mode: "DELIVERY", delivery_by: over.deliveryBy ?? "PARTNER", delivery_fee: fee, scheduled, delivery_date_time: when }
      : { mode: "TAKEOUT", scheduled, delivery_date_time: when },
    ...(delivery
      ? {
          delivery_address: {
            country: "BR",
            state: over.deliveryBy === "RESTAURANT" ? "AC" : "PR",
            city: over.city ?? (over.deliveryBy === "RESTAURANT" ? "Bujari" : "Maringá"),
            district: over.deliveryBy === "RESTAURANT" ? "Teste" : "Zona 07",
            street_name: "Rua Teste",
            street_number: "43",
            postal_code: process.env.SAIPOS_DEFAULT_POSTAL_CODE || "87020000",
            complement: "",
            reference: "",
          },
        }
      : {}),
    items: [
      {
        integration_code: ITEM_CODE,
        desc_item: "Teste",
        quantity,
        unit_price: ITEM_PRICE,
        notes: over.itemNotes ?? "",
        choice_items: [],
      },
    ],
    payment_types: [],
  };
  body.payment_types = over.payments ? over.payments(total) : [pay.cash(total, 0)];
  return body;
}

/** Duas formas de pagamento somando o total. */
const twoPayments = (total) => {
  const metade = Math.floor(total / 2);
  return [pay.cash(metade, 0), pay.card(round2(total - metade))];
};

/**
 * Cada cenário: { send: [pedidos a enviar], status: [atualizações de status, em ordem] }.
 * A numeração é a da planilha de cada módulo.
 */
function buildScenarios() {
  const list = [];
  const add = (modulo, numero, descricao, make) => list.push({ id: `${modulo.toLowerCase()}-${numero}`, modulo, numero, descricao, make });

  /* ---- Delivery (1 a 24) ---- */
  const D = (n, d, make) => add("Delivery", n, d, make);
  D(1, "Pedido de delivery com entrega pelo parceiro (mode: DELIVERY / delivery_by: PARTNER)", () => ({ send: [order("DELIVERY")] }));
  D(2, "Pedido de delivery com entrega pela loja (mode: DELIVERY / delivery_by: RESTAURANT)", () => ({
    send: [order("DELIVERY", { deliveryBy: "RESTAURANT" })],
  }));
  D(3, "Pedido agendado, com data e hora do agendamento nas observações (scheduled: true / delivery_date_time)", () => ({
    send: [order("DELIVERY", { scheduled: true })],
  }));
  D(4, "Pedido com o mesmo order_id (enviado duas vezes)", () => {
    const orderId = randomUUID();
    return { send: [order("DELIVERY", { orderId }), order("DELIVERY", { orderId })] };
  });
  D(5, "Pedido com caracteres especiais nas informações de Estado e Cidade do endereço", () => ({
    send: [order("DELIVERY", { city: "São José dos Pinhais - Açaí/Ç" })],
  }));
  D(6, "Pedido sem o telefone do cliente", () => ({
    send: [order("DELIVERY", { customer: { id: randomUUID(), name: "Teste Homologacao" } })],
  }));
  D(7, "Dois pedidos com o mesmo ID de cliente", () => ({
    send: [order("DELIVERY", { customerId: sharedCustomerId }), order("DELIVERY", { customerId: sharedCustomerId })],
  }));
  D(8, "Pedido com o consumidor não identificado (customer.id: -1)", () => ({
    send: [order("DELIVERY", { customer: { id: "-1", name: "Consumidor", phone: "44999999999" } })],
  }));
  D(9, "Pedido com código PDV correto de um produto/complemento", () => ({ send: [order("DELIVERY")] }));
  D(10, "Pedido com mais de uma forma de pagamento", () => ({ send: [order("DELIVERY", { payments: twoPayments })] }));
  D(11, "Pedido com uma forma de pagamento online (code: PARTNER_PAYMENT / type: ONLINE)", () => ({
    send: [order("DELIVERY", { payments: (t) => [pay.online(t)] })],
  }));
  D(12, "Pedido com uma forma de pagamento offline", () => ({ send: [order("DELIVERY", { payments: (t) => [pay.card(t)] })] }));
  D(13, "Pedido com pagamento em cartão e detalhes do tipo (code: CRE / complement: VISA)", () => ({
    send: [order("DELIVERY", { payments: (t) => [pay.cre(t)] })],
  }));
  D(14, "Pedido com pagamento em pix realizado no parceiro (code: PARTNER_PAYMENT / complement: pix / type: ONLINE)", () => ({
    send: [order("DELIVERY", { payments: (t) => [pay.pix(t)] })],
  }));
  D(15, "Pedido com pagamento em dinheiro e valor do troco (code: DIN / change_for: 5)", () => ({
    send: [order("DELIVERY", { payments: (t) => [pay.cash(t, 5)] })],
  }));
  D(16, "Pedido com observações dos itens (notes: sem cebola)", () => ({ send: [order("DELIVERY", { itemNotes: "sem cebola" })] }));
  D(17, "Pedido com observações do pedido (notes: entregar na rua 43)", () => ({
    send: [order("DELIVERY", { notes: "[Passaporte Burguer] entregar na rua 43" })],
  }));
  D(18, "Pedido com descontos (total_discount: 10)", () => ({ send: [order("DELIVERY", { discount: 10, quantity: 2 })] }));
  D(19, "Pedido com acréscimo (total_increase: 10)", () => ({ send: [order("DELIVERY", { increase: 10 })] }));
  D(20, "Pedido com entrega pelo parceiro com taxa de entrega (delivery_fee: 1)", () => ({ send: [order("DELIVERY", { deliveryFee: 1 })] }));
  D(21, "Pedido com entrega pela loja sem taxa de entrega (delivery_fee: 0)", () => ({
    send: [order("DELIVERY", { deliveryBy: "RESTAURANT", deliveryFee: 0 })],
  }));
  D(22, "Atualizar status de pedido cancelado pelo parceiro (delivery_by: PARTNER)", () => ({
    send: [order("DELIVERY")],
    status: ["CANCELLED"],
  }));
  D(23, "Atualizar status de pedido em entrega/saiu para entrega pelo parceiro (delivery_by: PARTNER)", () => ({
    send: [order("DELIVERY")],
    status: ["DISPATCHED"],
  }));
  D(24, "Atualizar status de pedido entregue pelo parceiro (delivery_by: PARTNER)", () => ({
    send: [order("DELIVERY")],
    status: ["DISPATCHED", "CONCLUDED"],
  }));

  /* ---- Takeout (1 a 15) ---- */
  const T = (n, d, make) => add("Takeout", n, d, make);
  T(1, "Pedido agendado, com data e hora do agendamento nas observações (scheduled: true / delivery_date_time)", () => ({
    send: [order("TAKEOUT", { scheduled: true })],
  }));
  T(2, "Pedido com o mesmo order_id (enviado duas vezes)", () => {
    const orderId = randomUUID();
    return { send: [order("TAKEOUT", { orderId }), order("TAKEOUT", { orderId })] };
  });
  T(3, "Dois pedidos com o mesmo ID de cliente", () => ({
    send: [order("TAKEOUT", { customerId: sharedCustomerId }), order("TAKEOUT", { customerId: sharedCustomerId })],
  }));
  T(4, "Pedido com o consumidor não identificado (customer.id: -1)", () => ({
    send: [order("TAKEOUT", { customer: { id: "-1", name: "Consumidor", phone: "44999999999" } })],
  }));
  T(5, "Pedido com código PDV correto de um produto/complemento", () => ({ send: [order("TAKEOUT")] }));
  T(6, "Pedido com mais de uma forma de pagamento", () => ({ send: [order("TAKEOUT", { payments: twoPayments })] }));
  T(7, "Pedido com uma forma de pagamento online (code: PARTNER_PAYMENT / type: ONLINE)", () => ({
    send: [order("TAKEOUT", { payments: (t) => [pay.online(t)] })],
  }));
  T(8, "Pedido com uma forma de pagamento offline", () => ({ send: [order("TAKEOUT", { payments: (t) => [pay.card(t)] })] }));
  T(9, "Pedido com pagamento em cartão e detalhes do tipo (code: CRE / complement: VISA)", () => ({
    send: [order("TAKEOUT", { payments: (t) => [pay.cre(t)] })],
  }));
  T(10, "Pedido com pagamento em pix realizado no parceiro (code: PARTNER_PAYMENT / complement: pix / type: ONLINE)", () => ({
    send: [order("TAKEOUT", { payments: (t) => [pay.pix(t)] })],
  }));
  T(11, "Pedido com pagamento em dinheiro e valor do troco (code: DIN / change_for: 5)", () => ({
    send: [order("TAKEOUT", { payments: (t) => [pay.cash(t, 5)] })],
  }));
  T(12, "Pedido com observações dos itens (notes: sem cebola)", () => ({ send: [order("TAKEOUT", { itemNotes: "sem cebola" })] }));
  T(13, "Pedido com observações do pedido (notes: entregar na rua 43)", () => ({
    send: [order("TAKEOUT", { notes: "[Passaporte Burguer] entregar na rua 43" })],
  }));
  T(14, "Pedido com descontos (total_discount: 10)", () => ({ send: [order("TAKEOUT", { discount: 10, quantity: 2 })] }));
  T(15, "Pedido com acréscimo (total_increase: 10)", () => ({ send: [order("TAKEOUT", { increase: 10 })] }));

  return list;
}

/* ------------------------------------------------------------------ */
/* Execução                                                             */
/* ------------------------------------------------------------------ */

const csvCell = (value) => `"${String(value ?? "").replace(/"/g, '""').replace(/\r?\n/g, " ")}"`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(token, path, body) {
  try {
    const res = await fetch(`${baseUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: token },
      body: JSON.stringify(body),
    });
    return { http: res.status, text: await res.text() };
  } catch (error) {
    return { http: 0, text: `ERRO DE REDE: ${error instanceof Error ? error.message : String(error)}` };
  }
}

async function main() {
  const only = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  const all = buildScenarios();
  const list = only.length > 0 ? all.filter((s) => only.includes(s.id)) : all;
  if (list.length === 0) {
    console.error("Nenhum cenário encontrado. Ids válidos:", all.map((s) => s.id).join(", "));
    process.exit(1);
  }

  const token = await getToken();
  const rows = [["modulo", "cenario", "descricao", "order_id_enviado", "sale_number", "http", "retorno_json"]];

  for (const s of list) {
    const { send, status = [] } = s.make();
    const results = [];
    for (const body of send) {
      const r = await call(token, "/order", body);
      let saleNumber = "";
      try {
        saleNumber = String(JSON.parse(r.text).sale_number ?? "");
      } catch {
        /* retorno não é JSON */
      }
      results.push({ label: "pedido", body, saleNumber, ...r });
      await sleep(300);
    }
    // Atualização de status só depois de o pedido ter sido aceito.
    if (results[0]?.http === 200) {
      for (const st of status) {
        await sleep(1500);
        const r = await call(token, "/update-order-status", { order_id: results[0].body.order_id, status: st });
        results.push({ label: `status ${st}`, body: results[0].body, saleNumber: "", ...r });
      }
    }

    const multi = results.length > 1;
    const join = (fn) => results.map((r, i) => (multi ? `[${i + 1}${r.label !== "pedido" ? " " + r.label : ""}] ` : "") + fn(r)).join(" | ");
    rows.push([
      s.modulo,
      s.numero,
      s.descricao,
      [...new Set(results.map((r) => r.body.order_id))].join(" | "),
      results.map((r) => r.saleNumber).filter(Boolean).join(" | "),
      results.map((r) => r.http).join(" / "),
      join((r) => r.text),
    ]);
    console.log(`[${s.modulo} ${s.numero}] HTTP ${results.map((r) => r.http).join("/")} sale ${results.map((r) => r.saleNumber).filter(Boolean).join(",") || "-"}`);
  }

  if (process.argv.includes("--csv")) {
    const file = `saipos-homologacao-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.csv`;
    writeFileSync(file, "﻿" + rows.map((r) => r.map(csvCell).join(";")).join("\r\n"), "utf8");
    console.log(`\nResultado salvo em ${file}`);
  } else {
    console.log("\nCSV não gerado (use --csv para gravar o arquivo).");
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
