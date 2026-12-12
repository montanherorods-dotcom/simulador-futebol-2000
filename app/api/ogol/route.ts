import { NextRequest, NextResponse } from "next/server";

function analisarPosicoesOgol(raw: string) {
  const t = raw.toLowerCase();
  const setores = new Set<string>();
  const lados = new Set<string>();
  let principal = "MC";

  const temGoleiro = t.includes("goleiro") || t.includes("guarda-redes");
  const temLD = t.includes("lateral direito") || t.includes("defesa direito");
  const temLE = t.includes("lateral esquerdo") || t.includes("defesa esquerdo");
  const temZagueiro = t.includes("zagueiro") || t.includes("defesa central");
  const temDefensorGen = !temLD && !temLE && !temZagueiro && (t.includes("defensor") || t.includes("defesa"));
  const temVolante = t.includes("volante") || t.includes("médio defensivo") || t.includes("trinco");
  const temMeiaDir = t.includes("meia direito") || t.includes("médio direito") || t.includes("ala direito");
  const temMeiaEsq = t.includes("meia esquerdo") || t.includes("médio esquerdo") || t.includes("ala esquerdo");
  const temMeiaOf = t.includes("meia atacante") || t.includes("meia ofensivo") || t.includes("médio ofensivo");
  const temMeiaGen = t.includes("meia") || t.includes("médio");
  const temCentroAvante = t.includes("centro-avante") || t.includes("centroavante") || t.includes("ponta de lança");
  const temPontaDir = t.includes("ponta direita") || t.includes("extremo direito");
  const temPontaEsq = t.includes("ponta esquerda") || t.includes("extremo esquerdo");
  const temAtacanteGen = t.includes("atacante") || t.includes("avançado") || t.includes("ponta");

  if (temGoleiro) {
    return { principal: "G", setores: ["D"], lados: ["C"], detalhada: "GK (C)" };
  }

  if (temLD) { setores.add("D"); lados.add("D"); principal = "LD"; }
  if (temLE) { setores.add("D"); lados.add("E"); if (principal === "MC") principal = "LE"; }
  if (temZagueiro) { setores.add("D"); lados.add("C"); if (principal === "MC") principal = "Z"; }
  if (temDefensorGen) { setores.add("D"); if (principal === "MC") principal = "Z"; }

  if (temVolante) { setores.add("DM"); lados.add("C"); if (principal === "MC") principal = "V"; }
  if (temMeiaDir) { setores.add("M"); lados.add("D"); if (principal === "MC") principal = "M"; }
  if (temMeiaEsq) { setores.add("M"); lados.add("E"); if (principal === "MC") principal = "M"; }
  if (temMeiaOf) { setores.add("AM"); lados.add("C"); if (principal === "MC") principal = "M"; }
  if (temMeiaGen && !temVolante && !temMeiaDir && !temMeiaEsq && !temMeiaOf) {
    setores.add("M");
    lados.add("C");
  }

  if (temCentroAvante) { setores.add("PL"); lados.add("C"); if (principal === "MC") principal = "A"; }
  if (temPontaDir) { setores.add("A"); lados.add("D"); if (principal === "MC") principal = "A"; }
  if (temPontaEsq) { setores.add("A"); lados.add("E"); if (principal === "MC") principal = "A"; }
  if (temAtacanteGen && !temCentroAvante && !temPontaDir && !temPontaEsq) {
    setores.add("A");
    if (principal === "MC") principal = "A";
  }

  if (setores.size === 0) { setores.add("M"); lados.add("C"); }

  const arrSetores = Array.from(setores);
  const arrLados = Array.from(lados);
  const detalhada = `${arrSetores.join("/")} ${arrLados.join("")}`.trim();

  return { principal, setores: arrSetores, lados: arrLados, detalhada };
}

function mapearPais(raw: string): string {
  const t = raw.toLowerCase();
  if (t.includes("argentin")) return "ARG";
  if (t.includes("urugua")) return "URU";
  if (t.includes("paragua")) return "PAR";
  if (t.includes("colômb") || t.includes("colomb")) return "COL";
  if (t.includes("chile")) return "CHI";
  if (t.includes("portug")) return "POR";
  if (t.includes("espanh")) return "ESP";
  if (t.includes("itál") || t.includes("ital")) return "ITA";
  if (t.includes("franç") || t.includes("franc")) return "FRA";
  if (t.includes("aleman")) return "GER";
  if (t.includes("inglat")) return "ENG";
  if (t.includes("holand")) return "NED";
  if (t.includes("jap")) return "JPN";
  return "BRA";
}
function extrairElencoOgol(linhas: string[], urlRef: string) {
  const idxElenco = linhas.findIndex((l) => l.trim().toLowerCase() === "elenco");
  const topo = linhas.slice(0, idxElenco > 0 ? idxElenco : 80);
  const idxAnoTopo = topo.findIndex((l) => /^(19[5-9]\d|20[0-2]\d)$/.test(l.trim()));
  const epocaM = urlRef.match(/epoca_id=(\d+)/)?.[1];
  const anoRealElenco = idxAnoTopo >= 0
    ? Number(topo[idxAnoTopo].trim())
    : epocaM
      ? 1900 + Number(epocaM) - 29
      : 1970;

  const clubeNome = idxAnoTopo > 0 ? topo[idxAnoTopo - 1].trim() : "";

  const elenco: any[] = [];
  const vistos = new Set<string>();
  let posAtual = analisarPosicoesOgol("Meia");

  const inicio = idxElenco >= 0 ? idxElenco + 1 : 0;
  for (let i = inicio; i < linhas.length; i++) {
    const l = linhas[i].trim();
    const low = l.toLowerCase();
    if (low.startsWith("+ estatísticas") || low === "top jogos" || low === "equipe técnica") break;

    if (low.startsWith("goleir") || low.startsWith("guarda-redes")) { posAtual = analisarPosicoesOgol("Goleiro"); continue; }
    if (low.startsWith("defens") || low.startsWith("defes") || low.startsWith("zagueir") || low.startsWith("lateral")) { posAtual = analisarPosicoesOgol("Defensor"); continue; }
    if (low.startsWith("meia") || low.startsWith("médio") || low.startsWith("medio") || low.startsWith("volant")) { posAtual = analisarPosicoesOgol("Meia"); continue; }
    if (low.startsWith("atacant") || low.startsWith("avançad") || low.startsWith("ponta")) { posAtual = analisarPosicoesOgol("Atacante"); continue; }

    const prox1 = linhas[i + 1] || "";
    const prox2 = linhas[i + 2] || "";
    const idadeM = prox2.match(/^([1-4]\d)\s*anos$/i);

    if ((l === "-" || /^\d{1,2}$/.test(l)) && prox1.length >= 2 && idadeM) {
      const nomeJog = prox1.trim();
      if (!vistos.has(nomeJog)) {
        vistos.add(nomeJog);
        const anoNascReal = anoRealElenco - Number(idadeM[1]);
        elenco.push({
          nome: nomeJog,
          url: urlRef,
          numero_camisa: l === "-" ? "" : Number(l),
          ano_nascimento: anoNascReal + 30,
          nacionalidade: "BRA",
          posicao_principal: posAtual.principal,
          posicoes_detalhadas: { texto: posAtual.detalhada, setores: posAtual.setores, lados: posAtual.lados },
          selecionado: true,
        });
      }
      i += 2;
    }
  }

  return { tipo: "ELENCO", clubeNome, anoSimulacao: anoRealElenco + 30, elenco };
}

function extrairJogadorOgol(linhas: string[]) {
  const idxDados = linhas.findIndex((l) => l.toUpperCase() === "DADOS PESSOAIS");
  const idxNomeLabel = linhas.findIndex((l, i) => i > idxDados && l === "Nome");
  const nomeRaw = idxNomeLabel >= 0 && linhas[idxNomeLabel + 1] ? linhas[idxNomeLabel + 1] : linhas[0] || "Atleta oGol";

  const idxNascLabel = linhas.findIndex((l, i) => i > idxDados && l.startsWith("Data de Nascimento"));
  const nascStr = idxNascLabel >= 0 ? linhas[idxNascLabel + 1] || "" : "";
  const anoNascReal = Number((nascStr.match(/\b(19\d\d|20\d\d)\b/) || [])[1] || 1948);

  const idxNacLabel = linhas.findIndex((l, i) => i > idxDados && l === "Nacionalidade");
  const nacStr = idxNacLabel >= 0 ? linhas[idxNacLabel + 1] || "Brasil" : "Brasil";

  // Lê todas as posições informadas abaixo do rótulo "Posição" até o próximo rótulo
  const idxPosLabel = linhas.findIndex((l, i) => i > idxDados && l === "Posição");
  let posTextoCompleto = "";
  if (idxPosLabel >= 0) {
    for (let k = idxPosLabel + 1; k < Math.min(idxPosLabel + 5, linhas.length); k++) {
      if (/^(pé preferencial|altura|peso|situação|naturalidade|país)/i.test(linhas[k])) break;
      posTextoCompleto += " " + linhas[k];
    }
  }
  const pos = analisarPosicoesOgol(posTextoCompleto || "Meia");

  const idxHist = linhas.findIndex((l) => l === "Histórico");
  const idxTransf = linhas.findIndex((l, i) => i > idxHist && l === "Transferências");
  const fimHist = idxTransf > idxHist ? idxTransf : linhas.length;

  const historicoBruto: { anoReal: number; clube: string; origem: string; jogos: number; gols: number; obs: string }[] = [];
  let anoCorrente = 0;

  if (idxHist >= 0) {
    for (let i = idxHist + 1; i < fimHist; i++) {
      const l = linhas[i];
      if (/^(19[6-9]\d|20[0-2]\d)$/.test(l)) {
        anoCorrente = Number(l);
        continue;
      }
      if (!anoCorrente || anoCorrente < 1970) continue;
      if (l.startsWith("[") || l === "D" || l === "Futebol" || l.startsWith("TEMPORADA")) continue;

      const cols = l.split(/\t+/).map((c) => c.trim()).filter(Boolean);
      if (cols.length === 0) continue;

      let clubeRaw = cols[0];
      const isEmp = /\(E\)/i.test(clubeRaw);
      let colchete = "";
      const empInline = clubeRaw.match(/\[([^\]]+)\]/);
      if (empInline) colchete = empInline[1].trim();
      clubeRaw = clubeRaw.replace(/\(E\)/gi, "").replace(/\[[^\]]+\]/g, "").trim();

      if (!colchete && linhas[i + 1]?.trim().startsWith("[") && linhas[i + 1]?.trim().endsWith("]")) {
        colchete = linhas[i + 1].trim().slice(1, -1).trim();
        i += 1;
      }

      const isS20 = /^s\d{2}$|^sub-?\d{2}$/i.test(colchete);
      const origem = isS20 ? "" : colchete;
      const jogos = Number(cols[1]) || 0;
      const gols = Number(cols[2]) || 0;

      if (clubeRaw.length >= 2 && !/^brasil$/i.test(clubeRaw)) {
        historicoBruto.push({
          anoReal: anoCorrente,
          clube: clubeRaw,
          origem,
          jogos,
          gols,
          obs: isS20 ? "S20" : isEmp || origem ? "Empréstimo" : "",
        });
      }
    }
  }

  return {
    tipo: "JOGADOR",
    atleta: {
      nome: nomeRaw.trim(),
      ano_nascimento: anoNascReal + 30,
      nacionalidade: mapearPais(nacStr),
      posicao_principal: pos.principal,
      posicoes_detalhadas: { texto: pos.detalhada, setores: pos.setores, lados: pos.lados },
      historicoBruto,
    },
  };
}

function extrairTextoPuro(texto: string, urlRef: string) {
  const linhas = texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (linhas.some((l) => l.toLowerCase() === "elenco") || urlRef.includes("/equipe/")) {
    return extrairElencoOgol(linhas, urlRef);
  }
  return extrairJogadorOgol(linhas);
}

export async function POST(req: NextRequest) {
  try {
    const { url, textoColado } = await req.json();
    if (textoColado && textoColado.trim().length > 10) {
      return NextResponse.json(extrairTextoPuro(textoColado, url || ""));
    }
    if (!url || !url.includes("ogol.com.br")) {
      return NextResponse.json({ error: "Cole o texto da página (Ctrl+A, Ctrl+C) na caixa abaixo!" }, { status: 400 });
    }
    const cleanUrl = url.replace(/^https?:\/\//, "");
    const resProxy = await fetch(`https://jina.ai{cleanUrl}`, { headers: { Accept: "text/plain" } });
    if (resProxy.ok) {
      return NextResponse.json(extrairTextoPuro(await resProxy.text(), url));
    }
    return NextResponse.json({ error: "Use o Plano B: abra o oGol no navegador, aperte Ctrl+A, Ctrl+C e cole na caixa abaixo!" }, { status: 403 });
  } catch (err: any) {
    return NextResponse.json({ error: "Use o Plano B: abra o oGol no navegador, aperte Ctrl+A, Ctrl+C e cole na caixa abaixo!" }, { status: 500 });
  }
}
