import { supabase } from "./supabase";
import { avancarFasesSerieCD } from "./motorSerieCD";
import { avancarFasesSerieAB } from "./motorSerieAB";
import { avancarFasesConmebol } from "./motorConmebol";
import { avancarEuropaEMundial } from "./motorEuropaMundial";


function ordenarClassif(lista: any[]) {


  return [...lista].sort((a, b) => {
    if (b.pontos !== a.pontos) return b.pontos - a.pontos;
    if (b.vitorias !== a.vitorias) return b.vitorias - a.vitorias;
    const sgA = a.gols_pro - a.gols_contra;
    const sgB = b.gols_pro - b.gols_contra;
    if (sgB !== sgA) return sgB - sgA;
    return b.gols_pro - a.gols_pro;
  });
}

function vencedorMataMata(
  jogos: any[],
  idA: number,
  idB: number,
  campanhaMap: Map<number, number>
): number {
  let golsA = 0, golsB = 0, foraA = 0, foraB = 0;
  for (const j of jogos) {
    const gm = Number(j.gols_mandante ?? 0);
    const gv = Number(j.gols_visitante ?? 0);
    if (j.mandante_id === idA) {
      golsA += gm; golsB += gv; foraB += gv;
    } else {
      golsB += gm; golsA += gv; foraA += gv;
    }
  }
  if (golsA !== golsB) return golsA > golsB ? idA : idB;
  if (jogos.length > 1 && foraA !== foraB) return foraA > foraB ? idA : idB;
  const posA = campanhaMap.get(idA) ?? 9999;
  const posB = campanhaMap.get(idB) ?? 9999;
  return posA < posB ? idA : idB;
}

function calcularTabelaDeJogos(ids: number[], jogos: any[]) {
  const mapa = new Map<number, any>();
  ids.forEach((id) =>
    mapa.set(id, { clube_id: id, pontos: 0, jogos: 0, vitorias: 0, empates: 0, derrotas: 0, gols_pro: 0, gols_contra: 0 })
  );
  for (const j of jogos) {
    if (j.status !== "CONFIRMADA") continue;
    const gm = Number(j.gols_mandante ?? 0);
    const gv = Number(j.gols_visitante ?? 0);
    const rM = mapa.get(j.mandante_id);
    const rV = mapa.get(j.visitante_id);
    if (!rM || !rV) continue;
    rM.jogos++; rV.jogos++;
    rM.gols_pro += gm; rM.gols_contra += gv;
    rV.gols_pro += gv; rV.gols_contra += gm;
    if (gm > gv) { rM.pontos += 3; rM.vitorias++; rV.derrotas++; }
    else if (gv > gm) { rV.pontos += 3; rV.vitorias++; rM.derrotas++; }
    else { rM.pontos++; rV.pontos++; rM.empates++; rV.empates++; }
  }
  return ordenarClassif(Array.from(mapa.values()));
}

async function processarCarioca(edId: number, classifs: any[], jogos: any[]): Promise<string | null> {
  const todosIds = Array.from(new Set(classifs.map((c) => c.clube_id)));
  const jogosGrupos11 = jogos.filter((j) =>
    ["Taça Rio - Grupo A", "Taça Rio - Grupo B", "Taça Guanabara"].includes(j.grupo)
  );
  const geralOrd = calcularTabelaDeJogos(todosIds, jogosGrupos11);
  const posGeral = new Map(geralOrd.map((r, i) => [r.clube_id, i]));

  const updatesClassif: any[] = [];
  for (const row of classifs) {
    let base: any[] = [];
    if (row.grupo === "Classificação Geral (11j)") base = geralOrd;
    else if (row.grupo.startsWith("Taça Guanabara - Grupo")) {
      const idsG = classifs.filter((c) => c.grupo === row.grupo).map((c) => c.clube_id);
      base = calcularTabelaDeJogos(idsG, jogos.filter((j) => j.grupo === "Taça Guanabara"));
    }
    const calc = base.find((b) => b.clube_id === row.clube_id);
    if (calc) updatesClassif.push({ ...row, ...calc });
  }
  if (updatesClassif.length > 0) await supabase.from("classificacoes").upsert(updatesClassif);

  const rioA = ordenarClassif(classifs.filter((c) => c.grupo === "Taça Rio - Grupo A"));
  const rioB = ordenarClassif(classifs.filter((c) => c.grupo === "Taça Rio - Grupo B"));
  const finalRio = jogos.filter((j) => j.grupo === "Final Taça Rio");
  if (rioA[0]?.jogos === 5 && rioB[0]?.jogos === 5 && finalRio.length === 0) {
    const m = ordenarClassif([rioA[0], rioB[0]])[0].clube_id;
    const v = m === rioA[0].clube_id ? rioB[0].clube_id : rioA[0].clube_id;
    await supabase.from("partidas").insert({
      edicao_id: edId, data_calendario: 11, semestre: 1,
      rodada_fase: "Final Taça Rio", grupo: "Final Taça Rio",
      mandante_id: m, visitante_id: v, status: "AGENDADA",
    });
    return "RJ: Final da Taça Rio gerada (Data 11)";
  }

  const gbA = ordenarClassif(updatesClassif.filter((c) => c.grupo === "Taça Guanabara - Grupo A"));
  const gbB = ordenarClassif(updatesClassif.filter((c) => c.grupo === "Taça Guanabara - Grupo B"));
  const finalGb = jogos.filter((j) => j.grupo === "Final Taça Guanabara");
  if (gbA[0]?.jogos === 6 && gbB[0]?.jogos === 6 && finalGb.length === 0) {
    const m = ordenarClassif([gbA[0], gbB[0]])[0].clube_id;
    const v = m === gbA[0].clube_id ? gbB[0].clube_id : gbA[0].clube_id;
    await supabase.from("partidas").insert({
      edicao_id: edId, data_calendario: 25, semestre: 1,
      rodada_fase: "Final Taça Guanabara", grupo: "Final Taça Guanabara",
      mandante_id: m, visitante_id: v, status: "AGENDADA",
    });
    return "RJ: Final da Taça Guanabara gerada (Data 25)";
  }

  const finalCar = jogos.filter((j) => j.grupo === "Final Carioca");
  if (finalRio[0]?.status === "CONFIRMADA" && finalGb[0]?.status === "CONFIRMADA" && finalCar.length === 0) {
    const campRio = vencedorMataMata(finalRio, finalRio[0].mandante_id, finalRio[0].visitante_id, new Map([[finalRio[0].mandante_id, 0], [finalRio[0].visitante_id, 1]]));
    const campGb = vencedorMataMata(finalGb, finalGb[0].mandante_id, finalGb[0].visitante_id, new Map([[finalGb[0].mandante_id, 0], [finalGb[0].visitante_id, 1]]));
    if (campRio === campGb) {
      await supabase.from("edicoes_competicao").update({ campeao_id: campRio }).eq("id", edId);
      return "RJ: Campeão Direto confirmado (venceu os 2 turnos)!";
    }
    const melhor = (posGeral.get(campRio) ?? 99) < (posGeral.get(campGb) ?? 99) ? campRio : campGb;
    const pior = melhor === campRio ? campGb : campRio;
    await supabase.from("partidas").insert([
      { edicao_id: edId, data_calendario: 27, semestre: 1, rodada_fase: "Final Carioca - Ida", grupo: "Final Carioca", mandante_id: pior, visitante_id: melhor, status: "AGENDADA" },
      { edicao_id: edId, data_calendario: 29, semestre: 1, rodada_fase: "Final Carioca - Volta", grupo: "Final Carioca", mandante_id: melhor, visitante_id: pior, status: "AGENDADA" },
    ]);
    return "RJ: Final Carioca (Ida e Volta) gerada (Datas 27 e 29)";
  }

  if (finalCar.length === 2 && finalCar.every((j) => j.status === "CONFIRMADA")) {
    const campeao = vencedorMataMata(finalCar, finalCar[0].mandante_id, finalCar[0].visitante_id, posGeral);
    await supabase.from("edicoes_competicao").update({ campeao_id: campeao }).eq("id", edId);
    return "RJ: Campeão Carioca definido!";
  }
  return null;
}

const FASES_CDB = [
  { nome: "1ª Fase", ida: 4, volta: 6, elimina2Gols: true, prox: "2ª Fase" },
  { nome: "2ª Fase", ida: 8, volta: 10, elimina2Gols: true, prox: "Oitavas" },
  { nome: "Oitavas", ida: 12, volta: 14, elimina2Gols: false, prox: "Quartas" },
  { nome: "Quartas", ida: 16, volta: 18, elimina2Gols: false, prox: "Semifinal" },
  { nome: "Semifinal", ida: 20, volta: 22, elimina2Gols: false, prox: "Final" },
  { nome: "Final", ida: 24, volta: 26, elimina2Gols: false, prox: null },
];

export async function avancarCopaDoBrasil(): Promise<string | null> {
  const { data: comps } = await supabase.from("competicoes").select("id").eq("nome", "Copa do Brasil").limit(1);
  const comp = comps?.[0];
  if (!comp) return null;

  const { data: eds } = await supabase.from("edicoes_competicao").select("id, campeao_id").eq("competicao_id", comp.id).eq("ano", 2000).limit(1);
  const ed = eds?.[0];
  if (!ed || ed.campeao_id) return null;

  const [{ data: jogos }, { data: clubes }] = await Promise.all([
    supabase.from("partidas").select("*").eq("edicao_id", ed.id),
    supabase.from("clubes").select("id, ranking_nacional"),
  ]);
  if (!jogos || !clubes) return null;

  const rankMap = new Map<number, number>(clubes.map((c: any) => [c.id, c.ranking_nacional ?? 9999]));

  for (let idx = 0; idx < FASES_CDB.length; idx++) {
    const fase = FASES_CDB[idx];
    const jogosFase = jogos.filter((j) => j.grupo === fase.nome);
    if (jogosFase.length === 0) continue;

    const proxFase = FASES_CDB[idx + 1];
    if (proxFase && jogos.some((j) => j.grupo === proxFase.nome)) continue;

    // 1. Elimina volta quando visitante vence por 2+ gols na Ida (1ª e 2ª Fase)
    if (fase.elimina2Gols) {
      const idas = jogosFase.filter((j) => j.rodada_fase.includes("Ida") && j.status === "CONFIRMADA");
      const idsParaExcluir: number[] = [];
      for (const ida of idas) {
        if ((ida.gols_visitante ?? 0) - (ida.gols_mandante ?? 0) >= 2) {
          const volta = jogosFase.find(
            (v) => v.rodada_fase.includes("Volta") && v.mandante_id === ida.visitante_id && v.visitante_id === ida.mandante_id && v.status === "AGENDADA"
          );
          if (volta) idsParaExcluir.push(volta.id);
        }
      }
      if (idsParaExcluir.length > 0) {
        await supabase.from("partidas").delete().in("id", idsParaExcluir);
        return `Copa do Brasil (${fase.nome}): ${idsParaExcluir.length} jogo(s) de volta eliminados (vitória visitante por 2+ gols)!`;
      }
    }

    // 2. Se todos os jogos restantes da fase estão confirmados, avança
    if (!jogosFase.every((j) => j.status === "CONFIRMADA")) return null;

    const idas = jogosFase.filter((j) => j.rodada_fase.includes("Ida"));
    const classificados: number[] = [];
    for (const ida of idas) {
      const volta = jogosFase.find(
        (v) => v.rodada_fase.includes("Volta") && v.mandante_id === ida.visitante_id && v.visitante_id === ida.mandante_id
      );
      const duelos = volta ? [ida, volta] : [ida];
      classificados.push(vencedorMataMata(duelos, ida.visitante_id, ida.mandante_id, rankMap));
    }

    if (!proxFase) {
      await supabase.from("edicoes_competicao").update({ campeao_id: classificados[0] }).eq("id", ed.id);
      return "Copa do Brasil: Campeão definido!";
    }

    const ordenados = [...classificados].sort((a, b) => (rankMap.get(a) ?? 9999) - (rankMap.get(b) ?? 9999));
    const novasPartidas: any[] = [];
    const novasClassif: any[] = [];
    const metade = ordenados.length / 2;

    ordenados.forEach((id, i) => novasClassif.push({ edicao_id: ed.id, clube_id: id, grupo: proxFase.nome, posicao_anterior: i + 1 }));
    for (let i = 0; i < metade; i++) {
      const melhor = ordenados[i];
      const pior = ordenados[ordenados.length - 1 - i];
      novasPartidas.push(
        { edicao_id: ed.id, data_calendario: proxFase.ida, semestre: 1, rodada_fase: `${proxFase.nome} - Ida`, grupo: proxFase.nome, mandante_id: pior, visitante_id: melhor, status: "AGENDADA" },
        { edicao_id: ed.id, data_calendario: proxFase.volta, semestre: 1, rodada_fase: `${proxFase.nome} - Volta`, grupo: proxFase.nome, mandante_id: melhor, visitante_id: pior, status: "AGENDADA" }
      );
    }

    await Promise.all([
      supabase.from("classificacoes").insert(novasClassif),
      supabase.from("partidas").insert(novasPartidas),
    ]);
    return `Copa do Brasil: ${proxFase.nome} gerada (Datas ${proxFase.ida} e ${proxFase.volta})!`;
  }
  return null;
}

export async function avancarFasesEstaduais(): Promise<string[]> {
  const logs: string[] = [];
  const msgCdb = await avancarCopaDoBrasil();
  if (msgCdb) logs.push(msgCdb);
  const logsConmebol = await avancarFasesConmebol();
  logs.push(...logsConmebol);
  const logsEuropa = await avancarEuropaEMundial();
  logs.push(...logsEuropa);
  const logsAB = await avancarFasesSerieAB();
  logs.push(...logsAB);
  const logsCD = await avancarFasesSerieCD();
  logs.push(...logsCD);


  const { data: comps } = await supabase.from("competicoes").select("id, nome").eq("bloco", "BR_ESTADUAL");


  if (!comps) return logs;

  for (const comp of comps) {
    const { data: eds } = await supabase.from("edicoes_competicao").select("id, campeao_id").eq("competicao_id", comp.id).eq("ano", 2000).limit(1);
    const ed = eds?.[0];
    if (!ed || ed.campeao_id) continue;

    const [{ data: classifs }, { data: jogos }] = await Promise.all([
      supabase.from("classificacoes").select("*").eq("edicao_id", ed.id),
      supabase.from("partidas").select("*").eq("edicao_id", ed.id),
    ]);
    if (!classifs || !jogos) continue;

    if (comp.nome === "Campeonato Rio de Janeiro") {
      const msg = await processarCarioca(ed.id, classifs, jogos);
      if (msg) logs.push(msg);
      continue;
    }

    const ord = ordenarClassif(classifs);
    const posMap = new Map(ord.map((r, i) => [r.clube_id, i]));

    if (comp.nome === "Campeonato São Paulo") {
      if (ord[0]?.jogos === 15) {
        await supabase.from("edicoes_competicao").update({ campeao_id: ord[0].clube_id }).eq("id", ed.id);
        logs.push("SP: Campeão Paulista definido!");
      }
      continue;
    }

    if (comp.nome === "Campeonato Minas Gerais") {
      const semis = jogos.filter((j) => j.grupo === "Semifinal");
      const finais = jogos.filter((j) => j.grupo === "Final");
      if (ord[0]?.jogos === 11 && semis.length === 0) {
        await supabase.from("partidas").insert([
          { edicao_id: ed.id, data_calendario: 23, semestre: 1, rodada_fase: "Semifinal - Ida", grupo: "Semifinal", mandante_id: ord[3].clube_id, visitante_id: ord[0].clube_id, status: "AGENDADA" },
          { edicao_id: ed.id, data_calendario: 25, semestre: 1, rodada_fase: "Semifinal - Volta", grupo: "Semifinal", mandante_id: ord[0].clube_id, visitante_id: ord[3].clube_id, status: "AGENDADA" },
          { edicao_id: ed.id, data_calendario: 23, semestre: 1, rodada_fase: "Semifinal - Ida", grupo: "Semifinal", mandante_id: ord[2].clube_id, visitante_id: ord[1].clube_id, status: "AGENDADA" },
          { edicao_id: ed.id, data_calendario: 25, semestre: 1, rodada_fase: "Semifinal - Volta", grupo: "Semifinal", mandante_id: ord[1].clube_id, visitante_id: ord[2].clube_id, status: "AGENDADA" },
        ]);
        logs.push("MG: Semifinais geradas (Datas 23 e 25)");
      } else if (semis.length === 4 && semis.every((j) => j.status === "CONFIRMADA") && finais.length === 0) {
        const s1 = semis.filter((j) => [ord[0].clube_id, ord[3].clube_id].includes(j.mandante_id));
        const s2 = semis.filter((j) => [ord[1].clube_id, ord[2].clube_id].includes(j.mandante_id));
        const v1 = vencedorMataMata(s1, ord[0].clube_id, ord[3].clube_id, posMap);
        const v2 = vencedorMataMata(s2, ord[1].clube_id, ord[2].clube_id, posMap);
        const melhor = (posMap.get(v1) ?? 99) < (posMap.get(v2) ?? 99) ? v1 : v2;
        const pior = melhor === v1 ? v2 : v1;
        await supabase.from("partidas").insert([
          { edicao_id: ed.id, data_calendario: 27, semestre: 1, rodada_fase: "Final - Ida", grupo: "Final", mandante_id: pior, visitante_id: melhor, status: "AGENDADA" },
          { edicao_id: ed.id, data_calendario: 29, semestre: 1, rodada_fase: "Final - Volta", grupo: "Final", mandante_id: melhor, visitante_id: pior, status: "AGENDADA" },
        ]);
        logs.push("MG: Final gerada (Datas 27 e 29)");
      } else if (finais.length === 2 && finais.every((j) => j.status === "CONFIRMADA")) {
        const camp = vencedorMataMata(finais, finais[0].mandante_id, finais[0].visitante_id, posMap);
        await supabase.from("edicoes_competicao").update({ campeao_id: camp }).eq("id", ed.id);
        logs.push("MG: Campeão Mineiro definido!");
      }
      continue;
    }

    const finalUnica = jogos.filter((j) => j.grupo === "Final");
    if (ord[0]?.jogos === 14 && finalUnica.length === 0) {
      await supabase.from("partidas").insert({
        edicao_id: ed.id, data_calendario: 29, semestre: 1,
        rodada_fase: "Final", grupo: "Final",
        mandante_id: ord[0].clube_id, visitante_id: ord[1].clube_id, status: "AGENDADA",
      });
      logs.push(`${comp.nome}: Final única gerada (Data 29)`);
    } else if (finalUnica.length === 1 && finalUnica[0].status === "CONFIRMADA") {
      const camp = vencedorMataMata(finalUnica, finalUnica[0].mandante_id, finalUnica[0].visitante_id, posMap);
      await supabase.from("edicoes_competicao").update({ campeao_id: camp }).eq("id", ed.id);
      logs.push(`${comp.nome}: Campeão definido!`);
    }
  }
  return logs;
}
