import { supabase } from "./supabase";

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

// Gera tabela espelhada garantindo alternância nas 2 primeiras e 2 últimas rodadas e máx. 2 seguidos
export function gerarConfrontosBalanceados(ids: number[], dataInicio: number, semestre: number, edicaoId: number) {
  const n = ids.length;
  const totalRodadas = n - 1;
  const partidas: any[] = [];
  const historicoMando: Record<number, string[]> = {};
  ids.forEach((id) => (historicoMando[id] = []));

  for (let r = 0; r < totalRodadas; r++) {
    const isPonta = r === 0 || r === 1 || r === totalRodadas - 2 || r === totalRodadas - 1;

    for (let i = 0; i < n / 2; i++) {
      let c1 = i === 0 ? ids[0] : ids[((r + i) % (n - 1)) + 1];
      let c2 = ids[((r + n - 1 - i) % (n - 1)) + 1];

      const h1 = historicoMando[c1];
      const h2 = historicoMando[c2];
      const ult1 = h1[h1.length - 1];
      const pen1 = h1[h1.length - 2];

      let mandante = c1;
      let visitante = c2;

      // Evita 3 seguidos em casa/fora ou repetição nas 2 primeiras/2 últimas rodadas
      const c1PrecisaFora = (ult1 === "C" && pen1 === "C") || (isPonta && ult1 === "C");
      const c1PrecisaCasa = (ult1 === "F" && pen1 === "F") || (isPonta && ult1 === "F");

      if (c1PrecisaFora && h2[h2.length - 1] !== "C") {
        mandante = c2;
        visitante = c1;
      } else if (!c1PrecisaCasa && r % 2 === 1) {
        mandante = c2;
        visitante = c1;
      }

      historicoMando[mandante].push("C");
      historicoMando[visitante].push("F");

      partidas.push({
        edicao_id: edicaoId,
        data_calendario: dataInicio + r,
        semestre,
        rodada_fase: `${r + 1}ª Rodada`,
        mandante_id: mandante,
        visitante_id: visitante,
        status: "AGENDADA",
      });
    }
  }
  return partidas;
}

export async function gerarCalendarioInicial2000() {
  const { data: comps } = await supabase
    .from("competicoes")
    .select("id, nome")
    .in("divisao", [1, 2])
    .eq("bloco", "BR_NACIONAL");

  if (!comps || comps.length === 0) return;

  for (const comp of comps) {
    await supabase.from("edicoes_competicao").delete().eq("competicao_id", comp.id).eq("ano", 2000);

    const { data: edicao } = await supabase
      .from("edicoes_competicao")
      .insert({ competicao_id: comp.id, ano: 2000, status: "EM_ANDAMENTO" })
      .select()
      .single();

    if (!edicao) continue;

    const minR = comp.nome.includes("Série B") ? 21 : 1;
    const maxR = comp.nome.includes("Série B") ? 40 : 20;

    const { data: clubes } = await supabase
      .from("clubes")
      .select("id")
      .gte("ranking_nacional", minR)
      .lte("ranking_nacional", maxR)
      .order("ranking_nacional");

    if (!clubes || clubes.length < 2) continue;

    // Lote único na classificação e nas partidas
    await supabase.from("classificacoes").insert(
      clubes.map((c, i) => ({ edicao_id: edicao.id, clube_id: c.id, posicao_anterior: i + 1 }))
    );

    const partidasLote = gerarConfrontosBalanceados(
      clubes.map((c) => c.id),
      28,
      2,
      edicao.id
    );
    await supabase.from("partidas").insert(partidasLote);
  }
}
