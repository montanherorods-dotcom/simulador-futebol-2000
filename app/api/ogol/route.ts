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
export async function POST(req: NextRequest) {
  try {
    const { url } = await req.json();
    if (!url || !url.includes("ogol.com.br")) {
      return NextResponse.json({ error: "Informe uma URL válida do ogol.com.br" }, { status: 400 });
    }

    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/122.0.0.0 Safari/537.36",
        "Accept-Language": "pt-BR,pt;q=0.9",
      },
    });
    if (!res.ok) {
      return NextResponse.json({ error: `Erro ao acessar oGol (${res.status}).` }, { status: 400 });
    }

    const html = await res.text();
    const isJogador = url.includes("/jogador/");

    if (isJogador) {
      const titleMatch = html.match(/<title>(.*?)<\/title>/i);
      const nomeRaw = titleMatch ? titleMatch[1].split("::")[0].split("-")[0].trim() : "Atleta oGol";

      const nascMatch = html.match(/(?:Data de nascimento|Nascimento)[\s\S]{0,120}?(\d{4})/i);
      const anoNascReal = nascMatch ? Number(nascMatch[1]) : 1948;

      const nacMatch = html.match(/(?:Nacionalidade|País)[\s\S]{0,180}?>([A-Za-zÀ-ÿ\s]{3,30})</i);
      const nacionalidade = nacMatch ? mapearPais(nacMatch[1]) : "BRA";

      const posMatch = html.match(/(?:Posição)[\s\S]{0,180}?>([A-Za-zÀ-ÿ\s\/\-]{3,40})</i);
      const pos = posMatch ? mapearPosicao(posMatch[1]) : { principal: "MC", detalhada: "M C" };

      const historicoBruto: { anoReal: number; clube: string; jogos: number; obs: string }[] = [];
      const trMatches = html.match(/<tr[\s\S]*?<\/tr>/gi) || [];

      for (const tr of trMatches) {
        const anoM = tr.match(/\b(19[6-9]\d)\b/);
        const clubeM = tr.match(/href="\/equipe\/[^"]+"[^>]*>([^<]+)<\/a>/i);
        if (anoM && clubeM) {
          const anoReal = Number(anoM[1]);
          const clube = limparHtml(clubeM[1]);
          const tds = (tr.match(/<td[\s\S]*?<\/td>/gi) || []).map(limparHtml);
          const numJogos = tds.map((v) => Number(v)).find((n) => !isNaN(n) && n >= 0 && n < 120) ?? 1;
          const isEmp = /empr/i.test(tr);
          if (clube && !clube.toLowerCase().includes("brasil")) {
            historicoBruto.push({ anoReal, clube, jogos: numJogos, obs: isEmp ? "Empréstimo" : "" });
          }
        }
      }

      return NextResponse.json({
        tipo: "JOGADOR",
        atleta: {
          nome: limparHtml(nomeRaw),
          ano_nascimento: anoNascReal + 30, // Converte anos 70 -> era 2000 (+30y)
          nacionalidade,
          posicao_principal: pos.principal,
          posicoes_detalhadas: { texto: pos.detalhada },
          historicoBruto,
        },
      });
    }

    // MODO ELENCO EM BLOCO (ex.: /equipe/santos?epoca_id=99)
    const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    const clubeElencoRaw = h1Match ? limparHtml(h1Match[1]).split("(")[0].trim() : "";
    const epocaTitle = html.match(/\b(19[6-9]\d)\b/);
    const anoRealElenco = epocaTitle ? Number(epocaTitle[1]) : 1970;

    const elenco: any[] = [];
    const vistos = new Set<string>();
    const trMatches = html.match(/<tr[\s\S]*?<\/tr>/gi) || [];

    for (const tr of trMatches) {
      const linkM = tr.match(/href="(\/jogador\/[^"]+)"[^>]*>([^<]+)<\/a>/i);
      if (!linkM) continue;
      const href = `https://www.ogol.com.br${linkM[1]}`;
      const nomeJog = limparHtml(linkM[2]);
      if (!nomeJog || vistos.has(href)) continue;
      vistos.add(href);

      const textoLinha = limparHtml(tr);
      const pos = mapearPosicao(textoLinha);
      const anoM = textoLinha.match(/\b(19[3-6]\d)\b/);
      const idadeM = textoLinha.match(/\b([1-4]\d)\s*anos/i);
      const anoNascReal = anoM ? Number(anoM[1]) : idadeM ? anoRealElenco - Number(idadeM[1]) : 1948;

      elenco.push({
        nome: nomeJog,
        url: href,
        ano_nascimento: anoNascReal + 30, // Converte anos 70 -> era 2000 (+30y)
        nacionalidade: "BRA",
        posicao_principal: pos.principal,
        posicoes_detalhadas: { texto: pos.detalhada },
        selecionado: true,
      });
    }

    return NextResponse.json({
      tipo: "ELENCO",
      clubeNome: clubeElencoRaw,
      anoSimulacao: anoRealElenco + 30,
      elenco,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Erro interno ao ler oGol" }, { status: 500 });
  }
}
