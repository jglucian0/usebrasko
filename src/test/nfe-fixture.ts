/** Gera NF-e (modelo 55) mínima, válida para o parser, para os testes de importação. */
export type FixtureItem = { n: number; cProd: string; xProd: string; uCom: string; qCom: string; vUnCom: string; vProd: string };

export function nfeXml(opts: { key: string; items: FixtureItem[]; vNF: string; dhEmi?: string; cnpj?: string; number?: string }): string {
  const items = opts.items
    .map(
      (d) =>
        '<det nItem="' + d.n + '"><prod><cProd>' + d.cProd + "</cProd><xProd>" + d.xProd + "</xProd><NCM>02023000</NCM><CFOP>5102</CFOP><uCom>" + d.uCom + "</uCom><qCom>" + d.qCom + "</qCom><vUnCom>" + d.vUnCom + "</vUnCom><vProd>" + d.vProd + "</vProd></prod></det>",
    )
    .join("");
  const inf =
    '<infNFe versao="4.00" Id="NFe' + opts.key + '"><ide><mod>55</mod><serie>1</serie><nNF>' + (opts.number ?? "1") + "</nNF><dhEmi>" + (opts.dhEmi ?? "2026-05-10T14:30:00-03:00") + "</dhEmi></ide><emit><CNPJ>" + (opts.cnpj ?? "12345678000195") + "</CNPJ><xNome>FORNECEDOR TESTE LTDA</xNome></emit>" + items + "<total><ICMSTot><vNF>" + opts.vNF + "</vNF></ICMSTot></total></infNFe>";
  return '<?xml version="1.0" encoding="UTF-8"?><NFe xmlns="http://www.portalfiscal.inf.br/nfe">' + inf + "</NFe>";
}

/** Chave de acesso de 44 dígitos distinta por número. */
export const accessKey = (n: number) => String(n).padStart(44, "0");
