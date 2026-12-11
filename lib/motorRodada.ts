import { supabase } from "./supabase";

const DATAS_ESTADUAIS = Array.from({ length: 15 }, (_, i) => i * 2 + 1).filter((d) => d !== 4);
const DATAS_COPAS_GRUPOS = Array.from({ length: 6 }, (_, i) => 4 + i * 2);


export function simularGols(forcaAtaque: number, forcaDefesa: number, mando: "CASA" | "FORA" | "NEUTRO"): number {
  const bonusMando = mando === "CASA" ? 1.18 : mando === "FORA" ? 0.86 : 1.0;
  const razao = Math.pow(forcaAtaque / Math.max(forcaDefesa, 30), 2.1);
  const lambda = Math.max(0.15, Math.min(4.8, 1.25 * razao * bonusMando));
  let L = Math.exp(-lambda), k = 0, p = 1;
  do { k++; p *= Math.random(); } while (p > L && k < 9);
  return k - 1;
}

export function gerarConfrontosDatasEspecificas(ids: number[], datas: number[], semestre: number, edicaoId: number, grupo = "UNICO") {
  const n = ids.length;
  const totalRodadas = Math.min(datas.length, n - 1);
  const partidas: any[] = [];
  const hist: Record<number, string[]> = {};
  ids.forEach((id) => (hist[id] = []));

  for (let r = 0; r < totalRodadas; r++) {
    const isPonta = r === 0 || r === 1 || r === totalRodadas - 2 || r === totalRodadas - 1;
    for (let i = 0; i < n / 2; i++) {
      const c1 = i === 0 ? ids[0] : ids[((r + i) % (n - 1)) + 1];
      const c2 = ids[((r + n - 1 - i) % (n - 1)) + 1];
      const h1 = hist[c1], h2 = hist[c2];
      const ult1 = h1[h1.length - 1], pen1 = h1[h1.length - 2];

      let mandante = c1, visitante = c2;
      const precisaFora = (ult1 === "C" && pen1 === "C") || (isPonta && ult1 === "C");
      const precisaCasa = (ult1 === "F" && pen1 === "F") || (isPonta && ult1 === "F");

      if (precisaFora && h2[h2.length - 1] !== "C") { mandante = c2; visitante = c1; }
      else if (!precisaCasa && r % 2 === 1) { mandante = c2; visitante = c1; }

      hist[mandante].push("C");
      hist[visitante].push("F");

      partidas.push({
        edicao_id: edicaoId, data_calendario: datas[r], semestre,
        rodada_fase: `${r + 1}ª Rodada`, grupo, mandante_id: mandante, visitante_id: visitante, status: "AGENDADA",
      });
    }
  }
  return partidas;
}

export function gerarGruposIdaVolta(grupos: Record<string, number[]>, datas: number[], semestre: number, edicaoId: number) {
  const partidas: any[] = [];
  Object.entries(grupos).forEach(([nomeGrupo, ids]) => {
    const rodadasTurno = [
      [[ids[0], ids[1]], [ids[2], ids[3]]],
      [[ids[3], ids[0]], [ids[1], ids[2]]],
      [[ids[0], ids[2]], [ids[3], ids[1]]],
    ];
    const todasRodadas = [
      ...rodadasTurno,
      ...rodadasTurno.map((jogos) => jogos.map(([m, v]) => [v, m])),
    ];
    todasRodadas.forEach((jogos, rIdx) => {
      if (!datas[rIdx]) return;
      jogos.forEach(([m, v]) => {
        partidas.push({
          edicao_id: edicaoId, data_calendario: datas[rIdx], semestre,
          rodada_fase: `Grupos - ${rIdx + 1}ª Rodada`, grupo: nomeGrupo, mandante_id: m, visitante_id: v, status: "AGENDADA",
        });
      });
    });
  });
  return partidas;
}
export async function gerarCalendarioInicial2000() {
  await supabase.from("edicoes_competicao").delete().eq("ano", 2000);

  const [resComps, resClubes] = await Promise.all([
    supabase.from("competicoes").select("id, nome, bloco, regiao_id, divisao"),
    supabase.from("clubes").select("id, nome, regiao_id, ranking_nacional").order("ranking_nacional"),
  ]);

  const comps = resComps.data || [];
  const clubes = resClubes.data || [];

  // 1. SÉRIES A E B DO BRASILEIRÃO (DATAS 28 A 46)
  for (const comp of comps.filter((c) => c.bloco === "BR_NACIONAL" && [1, 2].includes(c.divisao))) {
    const { data: ed } = await supabase.from("edicoes_competicao").insert({ competicao_id: comp.id, ano: 2000 }).select().single();
    if (!ed) continue;
    const minR = comp.divisao === 2 ? 21 : 1;
    const maxR = comp.divisao === 2 ? 40 : 20;
    const lista = clubes.filter((cl) => cl.ranking_nacional >= minR && cl.ranking_nacional <= maxR);

    await supabase.from("classificacoes").insert(lista.map((c, i) => ({ edicao_id: ed.id, clube_id: c.id, posicao_anterior: i + 1 })));
    const datasS2 = Array.from({ length: 19 }, (_, i) => 28 + i);
    await supabase.from("partidas").insert(gerarConfrontosDatasEspecificas(lista.map((c) => c.id), datasS2, 2, ed.id));
  }

  // 2. TODOS OS 27 CAMPEONATOS ESTADUAIS (1º SEMESTRE - DATAS ÍMPARES 1 A 27)
  for (const est of comps.filter((c) => c.bloco === "BR_ESTADUAL")) {
    const lista = clubes.filter((cl) => cl.regiao_id === est.regiao_id);
    if (lista.length < 4) continue;
    const { data: ed } = await supabase.from("edicoes_competicao").insert({ competicao_id: est.id, ano: 2000 }).select().single();
    if (!ed) continue;

    await supabase.from("classificacoes").insert(lista.map((c, i) => ({ edicao_id: ed.id, clube_id: c.id, posicao_anterior: i + 1 })));
    await supabase.from("partidas").insert(gerarConfrontosDatasEspecificas(lista.map((c) => c.id), DATAS_ESTADUAIS, 1, ed.id));
  }

  // 3. COPA LIBERTADORES 2000 (16 CLUBES - 4 GRUPOS DE 4 - DATAS 4, 6, 8, 10, 12, 14)
  const compLib = comps.find((c) => c.nome === "Copa Libertadores");
  const nomesLib = [
    "Palmeiras", "Flamengo", "Corinthians", "Juventude",
    "Boca Juniors", "River Plate", "Peñarol", "Nacional-URU",
    "Olimpia", "Cerro Porteño", "Colo-Colo", "Universidad de Chile",
    "Atlético Nacional", "América de Cali", "Sporting Cristal", "LDU Quito"
  ];
  const clubesLib = nomesLib.map((n) => clubes.find((c) => c.nome === n)).filter(Boolean) as any[];
  if (compLib && clubesLib.length === 16) {
    const { data: edLib } = await supabase.from("edicoes_competicao").insert({ competicao_id: compLib.id, ano: 2000 }).select().single();
    if (edLib) {
      const gruposLib: Record<string, number[]> = {
        "Grupo A": [clubesLib[0].id, clubesLib[4].id, clubesLib[8].id, clubesLib[12].id],
        "Grupo B": [clubesLib[1].id, clubesLib[5].id, clubesLib[9].id, clubesLib[13].id],
        "Grupo C": [clubesLib[2].id, clubesLib[6].id, clubesLib[10].id, clubesLib[14].id],
        "Grupo D": [clubesLib[3].id, clubesLib[7].id, clubesLib[11].id, clubesLib[15].id],
      };
      const classifLib = Object.entries(gruposLib).flatMap(([g, ids]) =>
        ids.map((id, idx) => ({ edicao_id: edLib.id, clube_id: id, grupo: g, posicao_anterior: idx + 1 }))
      );
      await supabase.from("classificacoes").insert(classifLib);
      await supabase.from("partidas").insert(gerarGruposIdaVolta(gruposLib, DATAS_COPAS_GRUPOS, 1, edLib.id));
    }
  }

  // 4. COPA MERCOSUL 2000 (16 CLUBES - 4 GRUPOS DE 4 - DATAS 4, 6, 8, 10, 12, 14)
  const compMer = comps.find((c) => c.nome === "Copa Mercosul");
  const nomesMer = [
    "Atlético Mineiro", "Vitória", "Independiente", "San Lorenzo",
    "Vélez Sarsfield", "Rosario Central", "Racing Club", "Newell's Old Boys",
    "Universitario", "Emelec", "Bolívar", "The Strongest",
    "Caracas FC", "Deportivo Táchira", "São Paulo", "Cruzeiro"
  ];
  const clubesMer = nomesMer.map((n) => clubes.find((c) => c.nome === n)).filter(Boolean) as any[];
  if (compMer && clubesMer.length === 16) {
    const { data: edMer } = await supabase.from("edicoes_competicao").insert({ competicao_id: compMer.id, ano: 2000 }).select().single();
    if (edMer) {
      const gruposMer: Record<string, number[]> = {
        "Grupo A": [clubesMer[0].id, clubesMer[4].id, clubesMer[8].id, clubesMer[12].id],
        "Grupo B": [clubesMer[1].id, clubesMer[5].id, clubesMer[9].id, clubesMer[13].id],
        "Grupo C": [clubesMer[2].id, clubesMer[6].id, clubesMer[10].id, clubesMer[14].id],
        "Grupo D": [clubesMer[3].id, clubesMer[7].id, clubesMer[11].id, clubesMer[15].id],
      };
      const classifMer = Object.entries(gruposMer).flatMap(([g, ids]) =>
        ids.map((id, idx) => ({ edicao_id: edMer.id, clube_id: id, grupo: g, posicao_anterior: idx + 1 }))
      );
      await supabase.from("classificacoes").insert(classifMer);
      await supabase.from("partidas").insert(gerarGruposIdaVolta(gruposMer, DATAS_COPAS_GRUPOS, 1, edMer.id));
    }
  }
}
