import { NextResponse } from "next/server";

export async function POST(req: Request) {
  try {
    const { url } = await req.json();
    if (!url || !url.includes("ogol.com.br")) {
      return NextResponse.json({ error: "URL inválida do oGol." }, { status: 400 });
    }

    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      },
    });
    const html = await res.text();

    // Extrai linhas da tabela de carreira do HTML do oGol
    const rows = Array.from(html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi));
    const historico: any[] = [];

    for (const row of rows) {
      const cols = Array.from(row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)).map((c) =>
        c[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
      );
      if (cols.length >= 4) {
        const anoMatch = cols[0].match(/\b(19[5-9]\d|20[0-2]\d)\b/);
        if (anoMatch) {
          const anoOriginal = Number(anoMatch[1]);
          historico.push({
            ano_original: anoOriginal,
            ano_paralelo: anoOriginal + 30,
            clube_nome: cols[1],
            jogos: parseInt(cols[2]) || 0,
            gols: parseInt(cols[3]) || 0,
          });
        }
      }
    }

    return NextResponse.json({ historico });
  } catch (err: any) {
    return NextResponse.json({ error: "Não foi possível ler o link diretamente. Use a opção de colar a tabela." }, { status: 500 });
  }
}
