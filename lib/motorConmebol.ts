import { supabase } from "./supabase";

const DATAS_GRUPOS_SUL = Array.from({ length: 6 }, (_, i) => 4 + i * 2);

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

function vencedorSul(jogos: any[], idMelhor: number, idPior: number): number {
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
export async function avancarFasesConmebol(): Promise<string[]> {
  const logs: string[] = [];
  const [{ data: comps }, { data: clubes }] = await Promise.all([
    supabase.from("competicoes").select("id, nome").in("nome", ["Copa Libertadores", "Copa Mercosul"]),
    supabase.from("clubes").select("id, regiao_id"),
  ]);
  if (!comps || !clubes) return logs;

  const regiaoClube = new Map<number, number>(clubes.map((c: any) => [c.id, c.regiao_id]));
  const compLib = comps.find((c) => c.nome === "Copa Libertadores");
  const compMer = comps.find((c) => c.nome === "Copa Mercosul");

  const { data: eds } = await supabase
    .from("edicoes_competicao")
    .select("*")
    .eq("ano", 2000)
    .in("competicao_id", [compLib?.id ?? 0, compMer?.id ?? 0]);

  const edLib = eds?.find((e) => e.competicao_id === compLib?.id);
  const edMer = eds?.find((e) => e.competicao_id === compMer?.id);

  // 1. MERCOSUL: PRELIMINAR (DATAS 2-3) -> 4 GRUPOS DE 4 (DATAS 4-14, SEM CHOQUE DE PAÍS)
  if (edMer) {
    const [{ data: clsMer }, { data: jgsMer }] = await Promise.all([
      supabase.from("classificacoes").select("*").eq("edicao_id", edMer.id),
      supabase.from("partidas").select("*").eq("edicao_id", edMer.id),
    ]);
    if (clsMer && jgsMer) {
      const prelim = jgsMer.filter((j) => j.grupo === "Preliminar");
      const jaTemGrupos = clsMer.some((c) => c.grupo.startsWith("Grupo "));
      if (prelim.length === 8 && prelim.every((j) => j.status === "CONFIRMADA") && !jaTemGrupos) {
        const diretos = clsMer.filter((c) => c.grupo === "Classificados Diretos").map((c) => c.clube_id);
        const idasP = prelim.filter((j) => j.rodada_fase.includes("Ida"));
        const vencsP = idasP.map((ida) => {
          const d = prelim.filter((j) => [ida.mandante_id, ida.visitante_id].includes(j.mandante_id));
          return vencedorSul(d, ida.visitante_id, ida.mandante_id);
        });
        const todos16 = [...diretos, ...vencsP];
        const grupos: number[][] = [[], [], [], []];
        const ordPais = [...todos16].sort((a, b) => (regiaoClube.get(a) ?? 0) - (regiaoClube.get(b) ?? 0));
        ordPais.forEach((cid, i) => grupos[i % 4].push(cid));

        const nomesG = ["Grupo A", "Grupo B", "Grupo C", "Grupo D"];
        const novasCls: any[] = [];
        const novasJgs: any[] = [];
        grupos.forEach((ids, idx) => {
          const g = nomesG[idx];
          ids.forEach((id, p) => novasCls.push({ edicao_id: edMer.id, clube_id: id, grupo: g, posicao_anterior: p + 1 }));
          const turno = [[[ids[0], ids[1]], [ids[2], ids[3]]], [[ids[3], ids[0]], [ids[1], ids[2]]], [[ids[0], ids[2]], [ids[3], ids[1]]]];
          [...turno, ...turno.map((j) => j.map(([m, v]) => [v, m]))].forEach((jogosR, rIdx) => {
            jogosR.forEach(([m, v]) => novasJgs.push({
              edicao_id: edMer.id, data_calendario: DATAS_GRUPOS_SUL[rIdx], semestre: 1,
              rodada_fase: `${rIdx + 1}ª Rodada`, grupo: g, mandante_id: m, visitante_id: v, status: "AGENDADA",
            }));
          });
        });
        await Promise.all([supabase.from("classificacoes").insert(novasCls), supabase.from("partidas").insert(novasJgs)]);
        logs.push("Mercosul: Grupos gerados após Preliminar (Datas 4 a 14)!");
      }
    }
  }

  // 2. LIBERTADORES & MERCOSUL: MATA-MATAS (QUARTAS 16-18, SEMI 20-22, FINAL 24-26)
  if (edLib && edMer) {
    const [{ data: clsLib }, { data: jgsLib }, { data: clsMer }, { data: jgsMer }] = await Promise.all([
      supabase.from("classificacoes").select("*").eq("edicao_id", edLib.id),
      supabase.from("partidas").select("*").eq("edicao_id", edLib.id),
      supabase.from("classificacoes").select("*").eq("edicao_id", edMer.id),
      supabase.from("partidas").select("*").eq("edicao_id", edMer.id),
    ]);

    if (clsLib && jgsLib && clsMer && jgsMer) {
      const nomesG = ["Grupo A", "Grupo B", "Grupo C", "Grupo D"];
      const libGruposOk = clsLib.filter((c) => nomesG.includes(c.grupo)).every((c) => c.jogos === 6);
      const merGruposOk = clsMer.some((c) => nomesG.includes(c.grupo)) && clsMer.filter((c) => nomesG.includes(c.grupo)).every((c) => c.jogos === 6);

      // Quartas Libertadores: Grupo A x Grupo B e Grupo C x Grupo D (1º decide em casa)
      if (!edLib.campeao_id && libGruposOk && !jgsLib.some((j) => j.grupo === "Quartas")) {
        const gA = ordenarGrupo(clsLib.filter((c) => c.grupo === "Grupo A"));
        const gB = ordenarGrupo(clsLib.filter((c) => c.grupo === "Grupo B"));
        const gC = ordenarGrupo(clsLib.filter((c) => c.grupo === "Grupo C"));
        const gD = ordenarGrupo(clsLib.filter((c) => c.grupo === "Grupo D"));
        const pares = [
          [gA[0].clube_id, gB[1].clube_id],
          [gB[0].clube_id, gA[1].clube_id],
          [gC[0].clube_id, gD[1].clube_id],
          [gD[0].clube_id, gC[1].clube_id],
        ];
        const novas: any[] = [];
        for (const [m, p] of pares) {
          novas.push(
            { edicao_id: edLib.id, data_calendario: 16, semestre: 1, rodada_fase: "Quartas - Ida", grupo: "Quartas", mandante_id: p, visitante_id: m, status: "AGENDADA" },
            { edicao_id: edLib.id, data_calendario: 18, semestre: 1, rodada_fase: "Quartas - Volta", grupo: "Quartas", mandante_id: m, visitante_id: p, status: "AGENDADA" }
          );
        }
        await supabase.from("partidas").insert(novas);
        logs.push("Libertadores: Quartas de Final (A×B e C×D) geradas (Datas 16 e 18)!");
      }

      // Quartas Mercosul (4 líderes Mercosul x 4 terceiros Libertadores)
      if (!edMer.campeao_id && libGruposOk && merGruposOk && !jgsMer.some((j) => j.grupo === "Quartas")) {
        const lideresMer = ordenarGrupo(nomesG.map((g) => ordenarGrupo(clsMer.filter((c) => c.grupo === g))[0])).map((r) => r.clube_id);
        const terceirosLib = ordenarGrupo(nomesG.map((g) => ordenarGrupo(clsLib.filter((c) => c.grupo === g))[2])).map((r) => r.clube_id);
        const novas: any[] = [];
        for (let i = 0; i < 4; i++) {
          const m = lideresMer[i], p = terceirosLib[3 - i];
          novas.push(
            { edicao_id: edMer.id, data_calendario: 16, semestre: 1, rodada_fase: "Quartas - Ida", grupo: "Quartas", mandante_id: p, visitante_id: m, status: "AGENDADA" },
            { edicao_id: edMer.id, data_calendario: 18, semestre: 1, rodada_fase: "Quartas - Volta", grupo: "Quartas", mandante_id: m, visitante_id: p, status: "AGENDADA" }
          );
        }
        await supabase.from("partidas").insert(novas);
        logs.push("Mercosul: Quartas de Final (Líderes Mercosul × 3ºs Libertadores) geradas (Datas 16 e 18)!");
      }

      // Avança Quartas -> Semi (reclassificação por campanha) -> Final para ambas
      for (const item of [
        { nome: "Libertadores", ed: edLib, cls: clsLib, jgs: jgsLib },
        { nome: "Mercosul", ed: edMer, cls: clsMer, jgs: jgsMer },
      ]) {
        if (item.ed.campeao_id) continue;
        const campMap = new Map(ordenarGrupo(item.cls.filter((c) => nomesG.includes(c.grupo))).map((r, i) => [r.clube_id, i]));
        const fases = [
          { nome: "Quartas", ida: 16, volta: 18, prox: "Semifinal" },
          { nome: "Semifinal", ida: 20, volta: 22, prox: "Final" },
          { nome: "Final", ida: 24, volta: 26, prox: null },
        ];
        for (let i = 0; i < fases.length; i++) {
          const f = fases[i];
          const jgsF = item.jgs.filter((j) => j.grupo === f.nome);
          if (jgsF.length === 0) continue;
          const prox = fases[i + 1];
          if (prox && item.jgs.some((j) => j.grupo === prox.nome)) continue;
          if (!jgsF.every((j) => j.status === "CONFIRMADA")) break;

          const idas = jgsF.filter((j) => j.rodada_fase.includes("Ida"));
          const vencs = idas.map((ida) => {
            const d = jgsF.filter((j) => [ida.mandante_id, ida.visitante_id].includes(j.mandante_id));
            return vencedorSul(d, ida.visitante_id, ida.mandante_id);
          });

          if (!prox) {
            await supabase.from("edicoes_competicao").update({ campeao_id: vencs[0] }).eq("id", item.ed.id);
            logs.push(`${item.nome}: Campeão definido!`);
            break;
          }

          const ordV = [...vencs].sort((a, b) => (campMap.get(a) ?? 99) - (campMap.get(b) ?? 99));
          const novas: any[] = [];
          for (let k = 0; k < ordV.length / 2; k++) {
            const m = ordV[k], p = ordV[ordV.length - 1 - k];
            novas.push(
              { edicao_id: item.ed.id, data_calendario: prox.ida, semestre: 1, rodada_fase: `${prox.nome} - Ida`, grupo: prox.nome, mandante_id: p, visitante_id: m, status: "AGENDADA" },
              { edicao_id: item.ed.id, data_calendario: prox.volta, semestre: 1, rodada_fase: `${prox.nome} - Volta`, grupo: prox.nome, mandante_id: m, visitante_id: p, status: "AGENDADA" }
            );
          }
          await supabase.from("partidas").insert(novas);
          logs.push(`${item.nome}: ${prox.nome} gerada (Datas ${prox.ida} e ${prox.volta})!`);
          break;
        }
      }
    }
  }

  return logs;
}
