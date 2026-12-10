import { supabase } from "./supabase";

// Simulação matemática com curva exponencial de força + fator mando
export function simularGols(forcaAtaque: number, forcaDefesa: number, mando: "CASA" | "FORA" | "NEUTRO"): number {
  const bonusMando = mando === "CASA" ? 1.18 : mando === "FORA" ? 0.86 : 1.0;
  const razao = Math.pow(forcaAtaque / Math.max(forcaDefesa, 30), 2.1);
  const lambda = Math.max(0.15, Math.min(4.8, 1.25 * razao * bonusMando));

  let L = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= Math.random();
  } while (p > L && k < 9);
  return k - 1;
}

// Busca próxima carta do Excel com janela de antecipação de até 2 jogos para coincidir o mando
export async function buscarCartaExcel(clubeId: number, ano: number, mandoDesejado: "CASA" | "FORA" | "NEUTRO") {
  const { data: fila } = await supabase
    .from("fila_excel_70")
    .select("*")
    .eq("clube_id", clubeId)
    .eq("ano_simulacao", ano)
    .eq("consumido", false)
    .order("data_origem", { ascending: true })
    .limit(3);

  if (!fila || fila.length === 0) return null;

  if (mandoDesejado !== "NEUTRO") {
    const compativel = fila.find((item) => item.mando === mandoDesejado);
    if (compativel) return compativel;
  }
  return fila[0];
}

// Resolve autores dos gols: Azul (se houver paralelo no semestre) ou Vermelho (nome original 70s)
export async function resolverArtilheiros(autoresRaw: string, clubeId: number, ano: number, semestre: number) {
  if (!autoresRaw || !autoresRaw.trim()) return [];
  const nomes = autoresRaw.split(",").map((n) => n.trim()).filter(Boolean);

  const { data: paralelos } = await supabase
    .from("paralelos_70")
    .select("nome_paralelo_70, atleta_id, atletas(nome)")
    .eq("clube_id", clubeId)
    .eq("ano", ano)
    .eq("semestre", semestre);

  return nomes.map((nome70) => {
    const match = (paralelos || []).find(
      (p: any) => p.nome_paralelo_70.toLowerCase() === nome70.toLowerCase()
    );
    if (match && match.atletas) {
      return { atleta_id: match.atleta_id, nome_exibicao: (match.atletas as any).nome, tipo: "AZUL" };
    }
    return { atleta_id: null, nome_exibicao: nome70, tipo: "VERMELHO" };
  });
}

// Gera tabela turno único (todos contra todos) para abrir a Temporada 2000
export async function gerarCalendarioInicial2000() {
  const { data: comps } = await supabase.from("competicoes").select("id, nome").in("divisao", [1, 2, 3]).eq("bloco", "BR_NACIONAL");
  if (!comps) return;

  for (const comp of comps) {
    const { data: edicao } = await supabase
      .from("edicoes_competicao")
      .upsert({ competicao_id: comp.id, ano: 2000, status: "EM_ANDAMENTO" }, { onConflict: "competicao_id,ano" })
      .select()
      .single();

    if (!edicao) continue;

    let minR = 1, maxR = 20;
    if (comp.nome.includes("Série B")) { minR = 21; maxR = 40; }
    if (comp.nome.includes("Série C")) continue; // Série C usa grupos

    const { data: clubes } = await supabase
      .from("clubes")
      .select("id")
      .gte("ranking_nacional", minR)
      .lte("ranking_nacional", maxR)
      .order("ranking_nacional");

    if (!clubes || clubes.length < 2) continue;

    // Insere na classificação
    await supabase.from("classificacoes").delete().eq("edicao_id", edicao.id);
    await supabase.from("classificacoes").insert(
      clubes.map((c, i) => ({ edicao_id: edicao.id, clube_id: c.id, posicao_anterior: i + 1 }))
    );

    // Gera 19 rodadas (Datas 28 a 46 = 2º Semestre)
    await supabase.from("partidas").delete().eq("edicao_id", edicao.id);
    const ids = clubes.map((c) => c.id);
    const n = ids.length;
    const partidasInsert: any[] = [];

    for (let r = 0; r < n - 1; r++) {
      for (let i = 0; i < n / 2; i++) {
        const casa = i === 0 ? ids[0] : ids[(r + i) % (n - 1) + 1];
        const fora = ids[(r + n - 1 - i) % (n - 1) + 1];
        partidasInsert.push({
          edicao_id: edicao.id,
          data_calendario: 28 + r,
          semestre: 2,
          rodada_fase: `${r + 1}ª Rodada`,
          mandante_id: r % 2 === 0 ? casa : fora,
          visitante_id: r % 2 === 0 ? fora : casa,
          status: "AGENDADA",
        });
      }
    }
    await supabase.from("partidas").insert(partidasInsert);
  }
}
