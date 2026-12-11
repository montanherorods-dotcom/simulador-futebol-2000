import { supabase } from "./supabase";

const DATAS_ESTADUAIS = Array.from({ length: 15 }, (_, i) => i * 2 + 1).filter((d) => d !== 4);
const DATAS_COPAS_SUL = Array.from({ length: 6 }, (_, i) => 4 + i * 2);
const DATAS_PRELIM_EUROPA = Array.from({ length: 2 }, (_, i) => 5 + i * 4); // Datas 5 e 9

export function simularGols(forcaAtaque: number, forcaDefesa: number, mando: "CASA" | "FORA" | "NEUTRO"): number {
  const bonusMando = mando === "CASA" ? 1.18 : mando === "FORA" ? 0.86 : 1.0;
  const razao = Math.pow(forcaAtaque / Math.max(forcaDefesa, 30), 2.1);
  const lambda = Math.max(0.15, Math.min(4.8, 1.25 * razao * bonusMando));
  let L = Math.exp(-lambda), k = 0, p = 1;
  do { k++; p *= Math.random(); } while (p > L && k < 9);
  return k - 1;
}

export function gerarConfrontosDatasEspecificas(ids: number[], datas: number[], semestre: number, edicaoId: number, grupo = "UNICO", inverterMando = false) {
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

      if (inverterMando) [mandante, visitante] = [visitante, mandante];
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

function gerarCariocaCompleto(clubesRJ: any[], edId: number) {
  const grandes = clubesRJ.filter((c) => ["Flamengo", "Fluminense", "Botafogo", "Vasco da Gama"].includes(c.nome));
  const menores = clubesRJ.filter((c) => !["Flamengo", "Fluminense", "Botafogo", "Vasco da Gama"].includes(c.nome));
  const gA = [...grandes.slice(0, 2), ...menores.slice(0, 4)].map((c) => c.id);
  const gB = [...grandes.slice(2, 4), ...menores.slice(4, 8)].map((c) => c.id);

  const classif: any[] = [];
  gA.forEach((id, i) => classif.push({ edicao_id: edId, clube_id: id, grupo: "Taça Rio - Grupo A", posicao_anterior: i + 1 }));
  gB.forEach((id, i) => classif.push({ edicao_id: edId, clube_id: id, grupo: "Taça Rio - Grupo B", posicao_anterior: i + 1 }));
  gA.forEach((id, i) => classif.push({ edicao_id: edId, clube_id: id, grupo: "Taça Guanabara - Grupo A", posicao_anterior: i + 1 }));
  gB.forEach((id, i) => classif.push({ edicao_id: edId, clube_id: id, grupo: "Taça Guanabara - Grupo B", posicao_anterior: i + 1 }));
  [...gA, ...gB].forEach((id, i) => classif.push({ edicao_id: edId, clube_id: id, grupo: "Classificação Geral (11j)", posicao_anterior: i + 1 }));

  const datasRio = DATAS_ESTADUAIS.slice(0, 5);
  const jogosRio = [
    ...gerarConfrontosDatasEspecificas(gA, datasRio, 1, edId, "Taça Rio - Grupo A"),
    ...gerarConfrontosDatasEspecificas(gB, datasRio, 1, edId, "Taça Rio - Grupo B"),
  ];

  const datasGb = DATAS_ESTADUAIS.slice(6, 12);
  const jogosGb: any[] = [];
  for (let r = 0; r < 6; r++) {
    for (let i = 0; i < 6; i++) {
      const a = gA[i], b = gB[(i + r) % 6];
      const casa = (i + r) % 2 === 0 ? a : b;
      const fora = casa === a ? b : a;
      jogosGb.push({ edicao_id: edId, data_calendario: datasGb[r], semestre: 1, rodada_fase: `Taça GB - ${r + 1}ª Rodada`, grupo: "Taça Guanabara", mandante_id: casa, visitante_id: fora, status: "AGENDADA" });
    }
  }
  return { classif, partidas: [...jogosRio, ...jogosGb] };
}
export async function gerarCalendarioInicial2000() {
  await supabase.from("edicoes_competicao").delete().eq("ano", 2000);

  const [resComps, resClubes, resRegioes] = await Promise.all([
    supabase.from("competicoes").select("id, nome, bloco, regiao_id, divisao"),
    supabase.from("clubes").select("id, nome, regiao_id, ranking_nacional").order("ranking_nacional"),
    supabase.from("regioes").select("id, sigla, continente, nivel_uefa, coeficiente_uefa").order("coeficiente_uefa", { ascending: false }),
  ]);

  const comps = resComps.data || [];
  const clubes = resClubes.data || [];
  const regioes = resRegioes.data || [];

  const { data: edicoesCriadas } = await supabase.from("edicoes_competicao").insert(comps.map((c) => ({ competicao_id: c.id, ano: 2000 }))).select();
  const mapaEdicao = new Map((edicoesCriadas || []).map((e: any) => [e.competicao_id, e.id]));

  const todasClassif: any[] = [];
  const todasPartidas: any[] = [];

  // 1. BRASILEIRÃO SÉRIES A, B E C (DATAS 28 A 46)
  for (const comp of comps.filter((c) => c.bloco === "BR_NACIONAL" && [1, 2].includes(c.divisao))) {
    const edId = mapaEdicao.get(comp.id);
    if (!edId) continue;
    const minR = comp.divisao === 2 ? 21 : 1, maxR = comp.divisao === 2 ? 40 : 20;
    const lista = clubes.filter((cl) => cl.ranking_nacional >= minR && cl.ranking_nacional <= maxR);
    lista.forEach((c, i) => todasClassif.push({ edicao_id: edId, clube_id: c.id, posicao_anterior: i + 1 }));
    todasPartidas.push(...gerarConfrontosDatasEspecificas(lista.map((c) => c.id), Array.from({ length: 19 }, (_, i) => 28 + i), 2, edId));
  }

  const compC = comps.find((c) => c.nome === "Campeonato Brasileiro - Série C");
  const clubesC = clubes.filter((cl) => cl.ranking_nacional >= 41 && cl.ranking_nacional <= 72);
  if (compC && mapaEdicao.get(compC.id) && clubesC.length === 32) {
    const edC = mapaEdicao.get(compC.id)!;
    const datasC = Array.from({ length: 14 }, (_, i) => 28 + i);
    ["Grupo A", "Grupo B", "Grupo C", "Grupo D"].forEach((g, idx) => {
      const slice = clubesC.slice(idx * 8, (idx + 1) * 8);
      slice.forEach((c, p) => todasClassif.push({ edicao_id: edC, clube_id: c.id, grupo: g, posicao_anterior: p + 1 }));
      todasPartidas.push(...gerarConfrontosDatasEspecificas(slice.map((c) => c.id), datasC, 2, edC, g));
    });
  }

  // 2. COPA DO BRASIL (64 CLUBES - 1ª FASE NAS DATAS 4 E 6)
  const compCdb = comps.find((c) => c.nome === "Copa do Brasil");
  const edCdb = compCdb ? mapaEdicao.get(compCdb.id) : null;
  const isentosSul = ["Palmeiras", "Flamengo", "Corinthians", "Juventude", "Atlético Mineiro", "Vitória"];
  if (edCdb) {
    const elegiveis = clubes.filter((c) => c.ranking_nacional <= 72 && !isentosSul.includes(c.nome)).slice(0, 64);
    elegiveis.forEach((c, i) => todasClassif.push({ edicao_id: edCdb, clube_id: c.id, grupo: "1ª Fase", posicao_anterior: i + 1 }));
    for (let i = 0; i < 32; i++) {
      todasPartidas.push(
        { edicao_id: edCdb, data_calendario: 4, semestre: 1, rodada_fase: "1ª Fase - Ida", grupo: "1ª Fase", mandante_id: elegiveis[63 - i].id, visitante_id: elegiveis[i].id, status: "AGENDADA" },
        { edicao_id: edCdb, data_calendario: 6, semestre: 1, rodada_fase: "1ª Fase - Volta", grupo: "1ª Fase", mandante_id: elegiveis[i].id, visitante_id: elegiveis[63 - i].id, status: "AGENDADA" }
      );
    }
  }

  // 3. TODOS OS 27 ESTADUAIS
  for (const est of comps.filter((c) => c.bloco === "BR_ESTADUAL")) {
    const edId = mapaEdicao.get(est.id);
    const lista = clubes.filter((cl) => cl.regiao_id === est.regiao_id);
    if (!edId || lista.length < 4) continue;

    if (est.nome === "Campeonato Rio de Janeiro") {
      const rj = gerarCariocaCompleto(lista, edId);
      todasClassif.push(...rj.classif);
      todasPartidas.push(...rj.partidas);
    } else if (est.nome === "Campeonato São Paulo") {
      lista.forEach((c, i) => todasClassif.push({ edicao_id: edId, clube_id: c.id, posicao_anterior: i + 1 }));
      todasPartidas.push(...gerarConfrontosDatasEspecificas(lista.map((c) => c.id), DATAS_ESTADUAIS, 1, edId));
    } else if (est.nome === "Campeonato Minas Gerais") {
      lista.forEach((c, i) => todasClassif.push({ edicao_id: edId, clube_id: c.id, posicao_anterior: i + 1 }));
      todasPartidas.push(...gerarConfrontosDatasEspecificas(lista.map((c) => c.id), DATAS_ESTADUAIS.slice(0, 11), 1, edId));
    } else {
      lista.forEach((c, i) => todasClassif.push({ edicao_id: edId, clube_id: c.id, posicao_anterior: i + 1 }));
      const ids = lista.map((c) => c.id);
      todasPartidas.push(...gerarConfrontosDatasEspecificas(ids, DATAS_ESTADUAIS.slice(0, 7), 1, edId, "UNICO", false));
      todasPartidas.push(...gerarConfrontosDatasEspecificas(ids, DATAS_ESTADUAIS.slice(7, 14), 1, edId, "UNICO", true));
    }
  }
  // 4. LIBERTADORES (16 GRUPOS) E MERCOSUL (12 DIRETOS + 8 PRELIMINAR DATAS 2 E 3)
  const edLib = mapaEdicao.get(comps.find((c) => c.nome === "Copa Libertadores")?.id || 0);
  const nomesLib = ["Palmeiras", "Flamengo", "Corinthians", "Juventude", "Boca Juniors", "River Plate", "Peñarol", "Nacional-URU", "Olimpia", "Cerro Porteño", "Colo-Colo", "Universidad de Chile", "Atlético Nacional", "América de Cali", "Sporting Cristal", "LDU Quito"];
  const clsLib = nomesLib.map((n) => clubes.find((c) => c.nome === n)).filter(Boolean) as any[];
  if (edLib && clsLib.length === 16) {
    ["Grupo A", "Grupo B", "Grupo C", "Grupo D"].forEach((g, idx) => {
      const ids = [clsLib[idx].id, clsLib[idx + 4].id, clsLib[idx + 8].id, clsLib[idx + 12].id];
      ids.forEach((id, p) => todasClassif.push({ edicao_id: edLib, clube_id: id, grupo: g, posicao_anterior: p + 1 }));
      const turno = [[[ids[0], ids[1]], [ids[2], ids[3]]], [[ids[3], ids[0]], [ids[1], ids[2]]], [[ids[0], ids[2]], [ids[3], ids[1]]]];
      [...turno, ...turno.map((j) => j.map(([m, v]) => [v, m]))].forEach((jogos, rIdx) => {
        jogos.forEach(([m, v]) => todasPartidas.push({ edicao_id: edLib, data_calendario: DATAS_COPAS_SUL[rIdx], semestre: 1, rodada_fase: `${rIdx + 1}ª Rodada`, grupo: g, mandante_id: m, visitante_id: v, status: "AGENDADA" }));
      });
    });
  }

  const edMer = mapaEdicao.get(comps.find((c) => c.nome === "Copa Mercosul")?.id || 0);
  if (edMer) {
    const diretosMer = ["Atlético Mineiro", "Vitória", "Independiente", "San Lorenzo", "Defensor Sporting", "Guaraní-PAR", "Universidad Católica", "Deportivo Cali", "Alianza Lima", "El Nacional", "Oriente Petrolero", "Estudiantes de Mérida"];
    diretosMer.forEach((nome, i) => {
      const c = clubes.find((cl) => cl.nome === nome);
      if (c) todasClassif.push({ edicao_id: edMer, clube_id: c.id, grupo: "Classificados Diretos", posicao_anterior: i + 1 });
    });
    const prelimMer = [["Universitario", "Emelec"], ["Bolívar", "The Strongest"], ["Caracas FC", "Deportivo Táchira"], ["Rosario Central", "Newell's Old Boys"]];
    prelimMer.forEach(([n1, n2]) => {
      const c1 = clubes.find((c) => c.nome === n1), c2 = clubes.find((c) => c.nome === n2);
      if (c1 && c2) {
        todasPartidas.push(
          { edicao_id: edMer, data_calendario: 2, semestre: 1, rodada_fase: "Preliminar - Ida", grupo: "Preliminar", mandante_id: c1.id, visitante_id: c2.id, status: "AGENDADA" },
          { edicao_id: edMer, data_calendario: 3, semestre: 1, rodada_fase: "Preliminar - Volta", grupo: "Preliminar", mandante_id: c2.id, visitante_id: c1.id, status: "AGENDADA" }
        );
      }
    });
  }

  // 5. PIRÂMIDE EUROPEIA (24 PAÍSES × 2 = 48 CLUBES: PRELIMINAR 1 E 2 NAS DATAS 5 E 9)
  const edUcl = mapaEdicao.get(comps.find((c) => c.nome === "Liga dos Campeões da Europa")?.id || 0);
  const edUefa = mapaEdicao.get(comps.find((c) => c.nome === "Copa da UEFA")?.id || 0);
  const edInter = mapaEdicao.get(comps.find((c) => c.nome === "Copa Intertoto")?.id || 0);

  const pN1 = regioes.filter((r) => r.nivel_uefa === 1);
  const pN2 = regioes.filter((r) => r.nivel_uefa === 2);
  const pN3 = regioes.filter((r) => r.nivel_uefa === 3);

  if (edUcl && edUefa && edInter && pN1.length === 8 && pN2.length === 8 && pN3.length === 8) {
    for (let i = 0; i < 8; i++) {
      const cls1 = clubes.filter((c) => c.regiao_id === pN1[i].id);
      const cls2 = clubes.filter((c) => c.regiao_id === pN2[i].id);
      const cls3 = clubes.filter((c) => c.regiao_id === pN3[i].id);

      if (cls1[0]) todasClassif.push({ edicao_id: edUcl, clube_id: cls1[0].id, grupo: "Diretos Grupos", posicao_anterior: i + 1 });
      if (cls3[1]) todasClassif.push({ edicao_id: edInter, clube_id: cls3[1].id, grupo: "Diretos Grupos", posicao_anterior: i + 1 });

      if (cls1[1] && cls2[0]) {
        todasPartidas.push(
          { edicao_id: edUcl, data_calendario: DATAS_PRELIM_EUROPA[0], semestre: 1, rodada_fase: "Preliminar 1 - Ida", grupo: "Preliminar 1", mandante_id: cls2[0].id, visitante_id: cls1[1].id, status: "AGENDADA" },
          { edicao_id: edUcl, data_calendario: DATAS_PRELIM_EUROPA[1], semestre: 1, rodada_fase: "Preliminar 1 - Volta", grupo: "Preliminar 1", mandante_id: cls1[1].id, visitante_id: cls2[0].id, status: "AGENDADA" }
        );
      }
      if (cls2[1] && cls3[0]) {
        todasPartidas.push(
          { edicao_id: edUefa, data_calendario: DATAS_PRELIM_EUROPA[0], semestre: 1, rodada_fase: "Preliminar 2 - Ida", grupo: "Preliminar 2", mandante_id: cls3[0].id, visitante_id: cls2[1].id, status: "AGENDADA" },
          { edicao_id: edUefa, data_calendario: DATAS_PRELIM_EUROPA[1], semestre: 1, rodada_fase: "Preliminar 2 - Volta", grupo: "Preliminar 2", mandante_id: cls2[1].id, visitante_id: cls3[0].id, status: "AGENDADA" }
        );
      }
    }
  }

  await Promise.all([
    supabase.from("classificacoes").insert(todasClassif),
    supabase.from("partidas").insert(todasPartidas),
  ]);
}
