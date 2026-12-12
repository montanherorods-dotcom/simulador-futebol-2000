import { NextRequest, NextResponse } from "next/server";

function mapearPosicao(raw: string) {
  const t = raw.toLowerCase();
  if (t.includes("goleiro") || t.includes("guarda-redes") || t === "g" || t === "gr") return { principal: "G", detalhada: "GK (C)" };
  if (t.includes("lateral direito") || t === "ld" || t === "dd") return { principal: "LD", detalhada: "D D" };
  if (t.includes("lateral esquerdo") || t === "le" || t === "de") return { principal: "LE", detalhada: "D E" };
  if (t.includes("zagueiro") || t.includes("defesa") || t === "z" || t === "dc") return { principal: "Z", detalhada: "D C" };
  if (t.includes("volante") || t.includes("trinco") || t === "v" || t === "md") return { principal: "V", detalhada: "MD C" };
  if (t.includes("atacante") || t.includes("avançado") || t.includes("ponta") || t === "a") return { principal: "A", detalhada: "PL (C)" };
  return { principal: "MC", detalhada: "M C" };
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
function extrairTextoPuro(texto: string, urlRef: string) {
  const linhas = texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const isJogador = urlRef.includes("/jogador/") || /data de nascimento|nascimento|nacionalidade/i.test(texto);

  if (isJogador) {
    const idxDados = linhas.findIndex((l) => /dados pessoais|data de nascimento|nacionalidade/i.test(l));
    const nomeRaw = idxDados > 0 ? linhas[idxDados - 1] : linhas[0] || "Atleta oGol";
    const nascM = texto.match(/(?:Data de nascimento|Nascimento)[\s\S]{0,80}?(\d{4})/i);
    const anoNascReal = nascM ? Number(nascM[1]) : 1948;
    const nacM = texto.match(/(?:Nacionalidade|País)[\s\S]{0,80}?\b(Brasil|Argentina|Uruguai|Paraguai|Colômbia|Chile|Portugal|Espanha|Itália|França|Alemanha|Inglaterra|Holanda|Japão)\b/i);
    const posM = texto.match(/(?:Posição)[\s\S]{0,80}?\b(Goleiro|Guarda-Redes|Lateral Direito|Lateral Esquerdo|Zagueiro|Defesa|Volante|Meia|Médio|Atacante|Avançado|Ponta)\b/i);
    const pos = posM ? mapearPosicao(posM[1]) : { principal: "MC", detalhada: "M C" };

    const historicoBruto: { anoReal: number; clube: string; jogos: number; obs: string }[] = [];
    for (const l of linhas) {
      const anoM = l.match(/\b(19[6-9]\d)\b/);
      if (!anoM) continue;
      const partes = l.split(/\t+|\s{2,}/).map((p) => p.trim()).filter(Boolean);
      const clube = partes.find((p) => !/^\d+$/.test(p) && !p.includes(anoM[1]) && p.length >= 3 && !/brasil|empr/i.test(p));
      const nums = partes.map(Number).filter((n) => !isNaN(n) && n >= 0 && n < 120);
      if (clube) {
        historicoBruto.push({ anoReal: Number(anoM[1]), clube, jogos: nums[0] ?? 1, obs: /empr/i.test(l) ? "Empréstimo" : "" });
      }
    }

    return {
      tipo: "JOGADOR",
      atleta: {
        nome: nomeRaw.split("::")[0].trim(),
        ano_nascimento: anoNascReal + 30,
        nacionalidade: nacM ? mapearPais(nacM[1]) : "BRA",
        posicao_principal: pos.principal,
        posicoes_detalhadas: { texto: pos.detalhada },
        historicoBruto,
      },
    };
  }

  const anoElencoM = urlRef.match(/epoca_id=(\d+)/) || texto.match(/\b(19[6-9]\d)\b/);
  const anoRealElenco = anoElencoM ? (anoElencoM[1].length === 4 ? Number(anoElencoM[1]) : 1900 + Number(anoElencoM[1]) - 29) : 1970;
  const elenco: any[] = [];
  const vistos = new Set<string>();
  let posAtual = { principal: "MC", detalhada: "M C" };

  for (const l of linhas) {
    if (/^(goleiros?|guarda-redes)$/i.test(l)) { posAtual = { principal: "G", detalhada: "GK (C)" }; continue; }
    if (/^(defesas?|zagueiros?|laterais)$/i.test(l)) { posAtual = { principal: "Z", detalhada: "D C" }; continue; }
    if (/^(meias?|médios?|volantes?)$/i.test(l)) { posAtual = { principal: "MC", detalhada: "M C" }; continue; }
    if (/^(atacantes?|avançados?)$/i.test(l)) { posAtual = { principal: "A", detalhada: "PL (C)" }; continue; }

    const idadeM = l.match(/\b([1-4]\d)\s*anos\b/i);
    if (!idadeM) continue;
    const cols = l.split(/\t+|\s{2,}/).map((c) => c.trim()).filter(Boolean);
    const nomeJog = cols.find((c) => c.length >= 3 && !/^\d+$/.test(c) && !/anos/i.test(c) && !/^(G|GR|LD|LE|Z|D|V|M|MC|A)$/i.test(c));
    if (!nomeJog || vistos.has(nomeJog)) continue;
    vistos.add(nomeJog);

    const colPos = cols.find((c) => /^(G|GR|LD|LE|Z|D|V|M|MC|A|Goleiro|Zagueiro|Lateral|Volante|Meia|Atacante)$/i.test(c));
    const pos = colPos ? mapearPosicao(colPos) : posAtual;
    const anoNascReal = anoRealElenco - Number(idadeM[1]);

    elenco.push({
      nome: nomeJog,
      url: urlRef,
      ano_nascimento: anoNascReal + 30,
      nacionalidade: "BRA",
      posicao_principal: pos.principal,
      posicoes_detalhadas: { texto: pos.detalhada },
      selecionado: true,
    });
  }

  return { tipo: "ELENCO", clubeNome: "", anoSimulacao: anoRealElenco + 30, elenco };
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
