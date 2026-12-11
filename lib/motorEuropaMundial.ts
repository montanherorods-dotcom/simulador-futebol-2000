import { supabase } from "./supabase";

const DATAS_GRUPOS_EUR = Array.of(29, 32, 34, 37, 39, 42);

function ordenarGrupo(lista: any[]) {
  return [...lista].sort((a, b) => {
    if (b.pontos !== a.pontos) return b.pontos - a.pontos;
    if (b.vitorias !== a.vitorias) return b.vitorias - a.vitorias;
    const sgA = a.gols_pro - a.gols_contra;
    const sgB = b.gols_pro - b.gols_contra;
    if (sgB !== sgA) return sgB - sgA;
    return b.gols_pro - a.gols_pro;
  });
}

function vencedorConfronto(jogos: any[], idMelhor: number, idPior: number): number {
  let gM = 0, gP = 0, fM = 0, fP = 0;
  for (const j of jogos) {
    const gm = Number(j.gols_mandante ?? 0);
    const gv = Number(j.gols_visitante ?? 0);
    if (j.mandante_id === idMelhor) { gM += gm; gP += gv; fP += gv; }
    else { gP += gm; gM += gv; fM += gv; }
  }
  if (gM !== gP) return gM > gP ? idMelhor : idPior;
  if (jogos.length > 1 && fM !== fP) return fM > fP ? idMelhor : idPior;
  return idMelhor;
}

function montarGruposSemChoque(ids16: number[], regiaoClube: Map<number, number>, edId: number) {
  const grupos: number[][] = [[], [], [], []];
  const ordPais = [...ids16].sort((a, b) => (regiaoClube.get(a) ?? 0) - (regiaoClube.get(b) ?? 0));
  ordPais.forEach((cid, i) => grupos[i % 4].push(cid));

  const nomesG = ["Grupo A", "Grupo B", "Grupo C", "Grupo D"];
  const novasCls: any[] = [];
  const novasJgs: any[] = [];

  grupos.forEach((ids, idx) => {
    const g = nomesG[idx];
    ids.forEach((id, p) => novasCls.push({ edicao_id: edId, clube_id: id, grupo: g, posicao_anterior: p + 1 }));
    const turno = [[[ids[0], ids[1]], [ids[2], ids[3]]], [[ids[3], ids[0]], [ids[1], ids[2]]], [[ids[0], ids[2]], [ids[3], ids[1]]]];
    [...turno, ...turno.map((j) => j.map(([m, v]) => [v, m]))].forEach((jogosR, rIdx) => {
      jogosR.forEach(([m, v]) => novasJgs.push({
        edicao_id: edId, data_calendario: DATAS_GRUPOS_EUR[rIdx], semestre: 2,
        rodada_fase: `${rIdx + 1}ª Rodada`, grupo: g, mandante_id: m, visitante_id: v, status: "AGENDADA",
      }));
    });
  });
  return { novasCls, novasJgs };
}
async function avancarCopasNacionais(comps: any[], rankMap: Map<number, number>): Promise<string[]> {
  const logs: string[] = [];
  const copas = comps.filter((c) => c.bloco === "EXT_COPA");
  if (copas.length === 0) return logs;

  const { data: eds } = await supabase
    .from("edicoes_competicao")
    .select("*")
    .eq("ano", 2000)
    .in("competicao_id", copas.map((c) => c.id));
  if (!eds) return logs;

  const fasesCopa = [
    { nome: "1ª Fase", ida: 2, volta: 5, prox: "Oitavas", proxIda: 14, proxVolta: 17 },
    { nome: "Oitavas", ida: 14, volta: 17, prox: "Quartas", proxIda: 19, proxVolta: 21 },
    { nome: "Quartas", ida: 19, volta: 21, prox: "Semifinal", proxIda: 23, proxVolta: 25 },
    { nome: "Semifinal", ida: 23, volta: 25, prox: "Final", proxIda: 27, proxVolta: null },
    { nome: "Final", ida: 27, volta: null, prox: null, proxIda: null, proxVolta: null },
  ];

  for (const copa of copas) {
    const ed = eds.find((e) => e.competicao_id === copa.id);
    if (!ed || ed.campeao_id) continue;

    const { data: jogos } = await supabase.from("partidas").select("*").eq("edicao_id", ed.id);
    if (!jogos) continue;

    for (let i = 0; i < fasesCopa.length; i++) {
      const f = fasesCopa[i];
      const jgsF = jogos.filter((j) => j.grupo === f.nome);
      if (jgsF.length === 0) continue;
      if (f.prox && jogos.some((j) => j.grupo === f.prox)) continue;
      if (!jgsF.every((j) => j.status === "CONFIRMADA")) break;

      if (!f.prox) {
        const finalJ = jgsF[0];
        const mMelhor = (rankMap.get(finalJ.mandante_id) ?? 9999) < (rankMap.get(finalJ.visitante_id) ?? 9999) ? finalJ.mandante_id : finalJ.visitante_id;
        const pPior = mMelhor === finalJ.mandante_id ? finalJ.visitante_id : finalJ.mandante_id;
        const camp = vencedorConfronto([finalJ], mMelhor, pPior);
        await supabase.from("edicoes_competicao").update({ campeao_id: camp }).eq("id", ed.id);
        logs.push(`${copa.nome}: Campeão definido!`);
        break;
      }

      const idas = jgsF.filter((j) => j.rodada_fase.includes("Ida"));
      const vencs = idas.map((ida) => {
        const d = jgsF.filter((j) => [ida.mandante_id, ida.visitante_id].includes(j.mandante_id));
        return vencedorConfronto(d, ida.visitante_id, ida.mandante_id);
      });
      const ordV = [...vencs].sort((a, b) => (rankMap.get(a) ?? 9999) - (rankMap.get(b) ?? 9999));
      const novas: any[] = [];

      if (f.proxVolta === null) {
        novas.push({
          edicao_id: ed.id, data_calendario: f.proxIda, semestre: 1,
          rodada_fase: "Final", grupo: "Final",
          mandante_id: ordV[0], visitante_id: ordV[1], status: "AGENDADA",
        });
      } else {
        for (let k = 0; k < ordV.length / 2; k++) {
          const m = ordV[k], p = ordV[ordV.length - 1 - k];
          novas.push(
            { edicao_id: ed.id, data_calendario: f.proxIda, semestre: 1, rodada_fase: `${f.prox} - Ida`, grupo: f.prox, mandante_id: p, visitante_id: m, status: "AGENDADA" },
            { edicao_id: ed.id, data_calendario: f.proxVolta, semestre: 1, rodada_fase: `${f.prox} - Volta`, grupo: f.prox, mandante_id: m, visitante_id: p, status: "AGENDADA" }
          );
        }
      }
      await supabase.from("partidas").insert(novas);
      logs.push(`${copa.nome}: ${f.prox} gerada!`);
      break;
    }
  }
  return logs;
}
export async function avancarEuropaEMundial(): Promise<string[]> {
  const logs: string[] = [];
  const [{ data: comps }, { data: clubes }] = await Promise.all([
    supabase.from("competicoes").select("*"),
    supabase.from("clubes").select("id, regiao_id, ranking_nacional"),
  ]);
  if (!comps || !clubes) return logs;

  const regiaoClube = new Map<number, number>(clubes.map((c: any) => [c.id, c.regiao_id]));
  const rankMap = new Map<number, number>(clubes.map((c: any) => [c.id, c.ranking_nacional ?? 9999]));

  const logsCopas = await avancarCopasNacionais(comps, rankMap);
  logs.push(...logsCopas);

  const cUcl = comps.find((c) => c.nome === "Liga dos Campeões da Europa");
  const cUefa = comps.find((c) => c.nome === "Copa da UEFA");
  const cInter = comps.find((c) => c.nome === "Copa Intertoto");
  if (!cUcl || !cUefa || !cInter) return logs;

  const { data: eds } = await supabase
    .from("edicoes_competicao")
    .select("*")
    .eq("ano", 2000)
    .in("competicao_id", [cUcl.id, cUefa.id, cInter.id]);

  const edUcl = eds?.find((e) => e.competicao_id === cUcl.id);
  const edUefa = eds?.find((e) => e.competicao_id === cUefa.id);
  const edInter = eds?.find((e) => e.competicao_id === cInter.id);
  if (!edUcl || !edUefa || !edInter) return logs;

  const [{ data: clsUcl }, { data: jgsUcl }, { data: clsUefa }, { data: jgsUefa }, { data: clsInter }, { data: jgsInter }] = await Promise.all([
    supabase.from("classificacoes").select("*").eq("edicao_id", edUcl.id),
    supabase.from("partidas").select("*").eq("edicao_id", edUcl.id),
    supabase.from("classificacoes").select("*").eq("edicao_id", edUefa.id),
    supabase.from("partidas").select("*").eq("edicao_id", edUefa.id),
    supabase.from("classificacoes").select("*").eq("edicao_id", edInter.id),
    supabase.from("partidas").select("*").eq("edicao_id", edInter.id),
  ]);
  if (!clsUcl || !jgsUcl || !clsUefa || !jgsUefa || !clsInter || !jgsInter) return logs;

  const pre1 = jgsUcl.filter((j) => j.grupo === "Preliminar 1");
  const pre2 = jgsUefa.filter((j) => j.grupo === "Preliminar 2");
  const jaTemGruposEur = clsUcl.some((c) => c.grupo.startsWith("Grupo "));

  if (
    pre1.length === 16 && pre1.every((j) => j.status === "CONFIRMADA") &&
    pre2.length === 16 && pre2.every((j) => j.status === "CONFIRMADA") &&
    !jaTemGruposEur
  ) {
    const vencP1: number[] = [], perdP1: number[] = [];
    pre1.filter((j) => j.rodada_fase.includes("Ida")).forEach((ida) => {
      const d = pre1.filter((j) => [ida.mandante_id, ida.visitante_id].includes(j.mandante_id));
      const v = vencedorConfronto(d, ida.visitante_id, ida.mandante_id);
      vencP1.push(v);
      perdP1.push(v === ida.visitante_id ? ida.mandante_id : ida.visitante_id);
    });

    const vencP2: number[] = [], perdP2: number[] = [];
    pre2.filter((j) => j.rodada_fase.includes("Ida")).forEach((ida) => {
      const d = pre2.filter((j) => [ida.mandante_id, ida.visitante_id].includes(j.mandante_id));
      const v = vencedorConfronto(d, ida.visitante_id, ida.mandante_id);
      vencP2.push(v);
      perdP2.push(v === ida.visitante_id ? ida.mandante_id : ida.visitante_id);
    });

    const dirUcl = clsUcl.filter((c) => c.grupo === "Diretos Grupos").map((c) => c.clube_id);
    const dirInter = clsInter.filter((c) => c.grupo === "Diretos Grupos").map((c) => c.clube_id);

    const gUcl = montarGruposSemChoque([...dirUcl, ...vencP1], regiaoClube, edUcl.id);
    const gUefa = montarGruposSemChoque([...perdP1, ...vencP2], regiaoClube, edUefa.id);
    const gInter = montarGruposSemChoque([...perdP2, ...dirInter], regiaoClube, edInter.id);

    await Promise.all([
      supabase.from("classificacoes").insert([...gUcl.novasCls, ...gUefa.novasCls, ...gInter.novasCls]),
      supabase.from("partidas").insert([...gUcl.novasJgs, ...gUefa.novasJgs, ...gInter.novasJgs]),
    ]);
    logs.push("Europa: Grupos da Champions, UEFA e Intertoto gerados (Datas 29 a 42)!");
  }

  const nomesG = ["Grupo A", "Grupo B", "Grupo C", "Grupo D"];
  for (const item of [
    { nome: "Liga dos Campeões", ed: edUcl, cls: clsUcl, jgs: jgsUcl },
    { nome: "Copa da UEFA", ed: edUefa, cls: clsUefa, jgs: jgsUefa },
    { nome: "Copa Intertoto", ed: edInter, cls: clsInter, jgs: jgsInter },
  ]) {
    if (item.ed.campeao_id) continue;
    const grps = item.cls.filter((c) => nomesG.includes(c.grupo));
    if (grps.length < 16 || !grps.every((c) => c.jogos === 6)) continue;

    const campMap = new Map(ordenarGrupo(grps).map((r, i) => [r.clube_id, i]));
    const quartas = item.jgs.filter((j) => j.grupo === "Quartas");
    const semis = item.jgs.filter((j) => j.grupo === "Semifinal");
    const finalJ = item.jgs.filter((j) => j.grupo === "Final");

    if (quartas.length === 0) {
      const gA = ordenarGrupo(grps.filter((c) => c.grupo === "Grupo A"));
      const gB = ordenarGrupo(grps.filter((c) => c.grupo === "Grupo B"));
      const gC = ordenarGrupo(grps.filter((c) => c.grupo === "Grupo C"));
      const gD = ordenarGrupo(grps.filter((c) => c.grupo === "Grupo D"));
      const pares = [[gA[0].clube_id, gB[1].clube_id], [gB[0].clube_id, gA[1].clube_id], [gC[0].clube_id, gD[1].clube_id], [gD[0].clube_id, gC[1].clube_id]];
      const novas: any[] = [];
      for (const [m, p] of pares) {
        novas.push(
          { edicao_id: item.ed.id, data_calendario: 44, semestre: 2, rodada_fase: "Quartas - Ida", grupo: "Quartas", mandante_id: p, visitante_id: m, status: "AGENDADA" },
          { edicao_id: item.ed.id, data_calendario: 47, semestre: 2, rodada_fase: "Quartas - Volta", grupo: "Quartas", mandante_id: m, visitante_id: p, status: "AGENDADA" }
        );
      }
      await supabase.from("partidas").insert(novas);
      logs.push(`${item.nome}: Quartas (A×B e C×D) geradas (Datas 44 e 47)!`);
    } else if (quartas.every((j) => j.status === "CONFIRMADA") && semis.length === 0) {
      const idas = quartas.filter((j) => j.rodada_fase.includes("Ida"));
      const vencs = idas.map((ida) => vencedorConfronto(quartas.filter((j) => [ida.mandante_id, ida.visitante_id].includes(j.mandante_id)), ida.visitante_id, ida.mandante_id));
      const ordV = [...vencs].sort((a, b) => (campMap.get(a) ?? 99) - (campMap.get(b) ?? 99));
      await supabase.from("partidas").insert([
        { edicao_id: item.ed.id, data_calendario: 49, semestre: 2, rodada_fase: "Semifinal - Ida", grupo: "Semifinal", mandante_id: ordV[3], visitante_id: ordV[0], status: "AGENDADA" },
        { edicao_id: item.ed.id, data_calendario: 51, semestre: 2, rodada_fase: "Semifinal - Volta", grupo: "Semifinal", mandante_id: ordV[0], visitante_id: ordV[3], status: "AGENDADA" },
        { edicao_id: item.ed.id, data_calendario: 49, semestre: 2, rodada_fase: "Semifinal - Ida", grupo: "Semifinal", mandante_id: ordV[2], visitante_id: ordV[1], status: "AGENDADA" },
        { edicao_id: item.ed.id, data_calendario: 51, semestre: 2, rodada_fase: "Semifinal - Volta", grupo: "Semifinal", mandante_id: ordV[1], visitante_id: ordV[2], status: "AGENDADA" },
      ]);
      logs.push(`${item.nome}: Semifinais geradas (Datas 49 e 51)!`);
    } else if (semis.every((j) => j.status === "CONFIRMADA") && finalJ.length === 0) {
      const idas = semis.filter((j) => j.rodada_fase.includes("Ida"));
      const vencs = idas.map((ida) => vencedorConfronto(semis.filter((j) => [ida.mandante_id, ida.visitante_id].includes(j.mandante_id)), ida.visitante_id, ida.mandante_id));
      const ordV = [...vencs].sort((a, b) => (campMap.get(a) ?? 99) - (campMap.get(b) ?? 99));
      await supabase.from("partidas").insert({
        edicao_id: item.ed.id, data_calendario: 53, semestre: 2,
        rodada_fase: "Final", grupo: "Final",
        mandante_id: ordV[0], visitante_id: ordV[1], status: "AGENDADA",
      });
      logs.push(`${item.nome}: Final única gerada (Data 53)!`);
    } else if (finalJ.length === 1 && finalJ[0].status === "CONFIRMADA") {
      const camp = vencedorConfronto(finalJ, finalJ[0].mandante_id, finalJ[0].visitante_id);
      await supabase.from("edicoes_competicao").update({ campeao_id: camp }).eq("id", item.ed.id);
      logs.push(`${item.nome}: Campeão definido!`);
    }
  }

  // Mundial de Clubes (Data 54 - Campo Neutro no Japão)
  const cLib = comps.find((c) => c.nome === "Copa Libertadores");
  const cMun = comps.find((c) => c.nome === "Mundial de Clubes");
  if (cLib && cMun) {
    const { data: edsMun } = await supabase
      .from("edicoes_competicao")
      .select("*")
      .eq("ano", 2000)
      .in("competicao_id", [cLib.id, cUcl.id, cMun.id]);

    const edLibM = edsMun?.find((e) => e.competicao_id === cLib.id);
    const edUclM = edsMun?.find((e) => e.competicao_id === cUcl.id);
    const edMun = edsMun?.find((e) => e.competicao_id === cMun.id);

    if (edLibM?.campeao_id && edUclM?.campeao_id && edMun && !edMun.campeao_id) {
      const { data: jgsMun } = await supabase.from("partidas").select("*").eq("edicao_id", edMun.id);
      if (jgsMun && jgsMun.length === 0) {
        await supabase.from("partidas").insert({
          edicao_id: edMun.id, data_calendario: 54, semestre: 2,
          rodada_fase: "Final Mundial (Neutro - Japão)", grupo: "Final",
          mandante_id: edUclM.campeao_id, visitante_id: edLibM.campeao_id, status: "AGENDADA",
        });
        logs.push("Mundial de Clubes (Neutro - Japão) gerado na Data 54!");
      } else if (jgsMun && jgsMun.length === 1 && jgsMun[0].status === "CONFIRMADA") {
        const campM = vencedorConfronto(jgsMun, jgsMun[0].mandante_id, jgsMun[0].visitante_id);
        await supabase.from("edicoes_competicao").update({ campeao_id: campM }).eq("id", edMun.id);
        logs.push("Mundial de Clubes: Campeão Mundial definido!");
      }
    }
  }

  return logs;
}
