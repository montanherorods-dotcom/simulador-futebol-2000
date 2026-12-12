import { NextRequest, NextResponse } from "next/server";

function limparHtml(str: string) {
  return str
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function mapearPosicao(raw: string): { principal: string; detalhada: string } {
  const t = raw.toLowerCase();
  if (t.includes("goleiro") || t.includes("guarda-redes")) return { principal: "G", detalhada: "GK (C)" };
  if (t.includes("lateral direito") || t.includes("defesa direito")) return { principal: "LD", detalhada: "D D" };
  if (t.includes("lateral esquerdo") || t.includes("defesa esquerdo")) return { principal: "LE", detalhada: "D E" };
  if (t.includes("zagueiro") || t.includes("defesa central") || t.includes("defesa")) return { principal: "Z", detalhada: "D C" };
  if (t.includes("volante") || t.includes("médio defensivo") || t.includes("trinco")) return { principal: "V", detalhada: "MD C" };
  if (t.includes("atacante") || t.includes("avançado") || t.includes("ponta")) return { principal: "A", detalhada: "PL (C)" };
  if (t.includes("meia") || t.includes("médio")) return { principal: "MC", detalhada: "M C" };
  return { principal: "MC", detalhada: "M C" };
}

function mapearPais(raw: string): string {
  const t = raw.toLowerCase();
  if (t.includes("brasil")) return "BRA";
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
  if (t.includes("holand") || t.includes("países baixos")) return "NED";
  if (t.includes("jap")) return "JPN";
  return "BRA";
}

function extrairDeTextoOuHtml(conteudo: string, urlRef: string) {
  const isHtml = conteudo.includes("<html") || conteudo.includes("<tr");
  const isJogador = urlRef.includes("/jogador/") || (!urlRef.includes("/equipe/") && /data de nascimento|posição/i.test(conteudo));

  if (isJogador) {
    let nomeRaw = "Atleta oGol";
    if (isHtml) {
      const m = conteudo.match(/<title>(.*?)<\/title>/i);
      if (m) nomeRaw = m[1].split("::")[0].split("-")[0].trim();
    } else {
      const linhas = conteudo.split("\n").map((l) => l.trim()).filter(Boolean);
      const idxDados = linhas.findIndex((l) => /dados pessoais|data de nascimento|nacionalidade/i.test(l));
      if (idxDados > 0) nomeRaw = linhas[idxDados - 1].replace(/^#+\s*/, "").split("::")[0].trim();
      else if (linhas[0]) nomeRaw = linhas[0].replace(/^#+\s*/, "").split("::")[0].trim();
    }

    const nascMatch = conteudo.match(/(?:Data de nascimento|Nascimento)[\s\S]{0,120}?(\d{4})/i);
    const anoNascReal = nascMatch ? Number(nascMatch[1]) : 1948;

    const nacMatch = conteudo.match(/(?:Nacionalidade|País)[\s\S]{0,120}?\b(Brasil|Argentina|Uruguai|Paraguai|Colômbia|Chile|Portugal|Espanha|Itália|França|Alemanha|Inglaterra|Holanda|Japão)\b/i);
    const nacionalidade = nacMatch ? mapearPais(nacMatch[1]) : "BRA";

    const posMatch = conteudo.match(/(?:Posição)[\s\S]{0,120}?\b(Goleiro|Guarda-Redes|Lateral Direito|Lateral Esquerdo|Zagueiro|Defesa Central|Defesa|Volante|Médio Defensivo|Meia|Médio|Atacante|Avançado|Ponta)\b/i);
    const pos = posMatch ? mapearPosicao(posMatch[1]) : { principal: "MC", detalhada: "M C" };

    const historicoBruto: { anoReal: number; clube: string; jogos: number; obs: string }[] = [];

    if (isHtml) {
      const trMatches = conteudo.match(/<tr[\s\S]*?<\/tr>/gi) || [];
      for (const tr of trMatches) {
        const anoM = tr.match(/\b(19[6-9]\d)\b/);
        const clubeM = tr.match(/href="\/equipe\/[^"]+"[^>]*>([^<]+)<\/a>/i);
        if (anoM && clubeM) {
          const anoReal = Number(anoM[1]);
          const clube = limparHtml(clubeM[1]);
          const tds = (tr.match(/<td[\s\S]*?<\/td>/gi) || []).map(limparHtml);
          const numJogos = tds.map((v) => Number(v)).find((n) => !isNaN(n) && n >= 0 && n < 120) ?? 1;
          if (clube && !clube.toLowerCase().includes("brasil")) {
            historicoBruto.push({ anoReal, clube, jogos: numJogos, obs: /empr/i.test(tr) ? "Empréstimo" : "" });
          }
        }
      }
    } else {
      const linhas = conteudo.split("\n");
      for (const linha of linhas) {
        const anoM = linha.match(/\b(19[6-9]\d)\b/);
        if (!anoM) continue;
        const anoReal = Number(anoM[1]);
        const linkClube = linha.match(/\[([^\]]+)\]\(https?:\/\/www\.ogol\.com\.br\/equipe\/[^)]+\)/i);
        const clubeTexto = linkClube ? linkClube[1] : linha.replace(anoM[0], "").replace(/\|/g, " ").trim().split(/\s{2,}|\t/)[0];
        const clube = clubeTexto?.replace(/\[.*?\]/g, "").trim();
        const nums = (linha.match(/\b\d+\b/g) || []).map(Number).filter((n) => n < 120);
        if (clube && clube.length >= 3 && !clube.toLowerCase().includes("brasil")) {
          historicoBruto.push({ anoReal, clube, jogos: nums[0] ?? 1, obs: /empr/i.test(linha) ? "Empréstimo" : "" });
        }
      }
    }

    return {
      tipo: "JOGADOR",
      atleta: {
        nome: limparHtml(nomeRaw),
        ano_nascimento: anoNascReal + 30,
        nacionalidade,
        posicao_principal: pos.principal,
        posicoes_detalhadas: { texto: pos.detalhada },
        historicoBruto,
      },
    };
  }

  // ELENCO EM BLOCO
  const epocaM = urlRef.match(/epoca_id=(\d+)/) || conteudo.match(/\b(19[6-9]\d)\b/);
  const anoRealElenco = epocaM ? (epocaM[1].length === 4 ? Number(epocaM[1]) : 1900 + Number(epocaM[1]) - 29) : 1970;
  const elenco: any[] = [];
  const vistos = new Set<string>();

  if (isHtml) {
    const trMatches = conteudo.match(/<tr[\s\S]*?<\/tr>/gi) || [];
    for (const tr of trMatches) {
      const linkM = tr.match(/href="(\/jogador\/[^"]+)"[^>]*>([^<]+)<\/a>/i);
      if (!linkM) continue;
      const nomeJog = limparHtml(linkM[2]);
      if (!nomeJog || vistos.has(nomeJog)) continue;
      vistos.add(nomeJog);
      const textoLinha = limparHtml(tr);
      const pos = mapearPosicao(textoLinha);
      const idadeM = textoLinha.match(/\b([1-4]\d)\s*anos/i);
      const anoNascReal = idadeM ? anoRealElenco - Number(idadeM[1]) : 1948;
      elenco.push({ nome: nomeJog, url: `https://ogol.com.br${linkM[1]}`, ano_nascimento: anoNascReal + 30, nacionalidade: "BRA", posicao_principal: pos.principal, posicoes_detalhadas: { texto: pos.detalhada }, selecionado: true });
    }
  } else {
    let posAtual = { principal: "MC", detalhada: "M C" };
    for (const linha of conteudo.split("\n")) {
      if (/goleiro|guarda-redes/i.test(linha)) posAtual = { principal: "G", detalhada: "GK (C)" };
      else if (/defesa|zagueiro|lateral/i.test(linha)) posAtual = { principal: "Z", detalhada: "D C" };
      else if (/meia|médio|volante/i.test(linha)) posAtual = { principal: "MC", detalhada: "M C" };
      else if (/atacante|avançado/i.test(linha)) posAtual = { principal: "A", detalhada: "PL (C)" };

      const linkM = linha.match(/\[([^\]]+)\]\((https?:\/\/www\.ogol\.com\.br\/jogador\/[^)]+)\)/i);
      if (!linkM) continue;
      const nomeJog = linkM[1].trim();
      if (!nomeJog || vistos.has(nomeJog)) continue;
      vistos.add(nomeJog);
      const idadeM = linha.match(/\b([1-4]\d)\s*anos/i);
      const anoNascReal = idadeM ? anoRealElenco - Number(idadeM[1]) : 1948;
      elenco.push({ nome: nomeJog, url: linkM[2], ano_nascimento: anoNascReal + 30, nacionalidade: "BRA", posicao_principal: posAtual.principal, posicoes_detalhadas: { texto: posAtual.detalhada }, selecionado: true });
    }
  }

  return { tipo: "ELENCO", clubeNome: "", anoSimulacao: anoRealElenco + 30, elenco };
}
export async function POST(req: NextRequest) {
  try {
    const { url, textoColado } = await req.json();

    if (textoColado && textoColado.trim().length > 20) {
      return NextResponse.json(extrairDeTextoOuHtml(textoColado, url || ""));
    }

    if (!url || !url.includes("ogol.com.br")) {
      return NextResponse.json({ error: "Informe uma URL válida do ogol.com.br" }, { status: 400 });
    }

    // 1. Tenta acesso direto com headers completos de navegador
    const resDireta = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7",
        "Referer": "https://ogol.com.br",
      },
    });

    if (resDireta.ok) {
      const html = await resDireta.text();
      return NextResponse.json(extrairDeTextoOuHtml(html, url));
    }

    // 2. Fallback via leitor proxy (contorna bloqueio 403 de IP de nuvem)
    const cleanUrl = url.replace(/^https?:\/\//, "");
    const resProxy = await fetch(`https://jina.ai{cleanUrl}`, {
      headers: { "Accept": "text/plain" },
    });

    if (resProxy.ok) {
      const texto = await resProxy.text();
      return NextResponse.json(extrairDeTextoOuHtml(texto, url));
    }

    return NextResponse.json(
      { error: "O oGol bloqueou o acesso automático (403). Abra a página no seu navegador, aperte Ctrl+A e Ctrl+C e cole na caixa abaixo!" },
      { status: 403 }
    );
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Erro interno ao ler oGol" }, { status: 500 });
  }
}
