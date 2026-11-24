// Telas de leitura: painel, quem está devendo, ranking e avisos.
import { Router } from "express";
import { exigirLogin } from "../auth.js";
import { config } from "../config.js";
import { db } from "../db.js";
import { avisosPara, buscarPrazos, calcularRanking, nomeCompleto, ORDENS_RANKING, paraJson, professoresAtivos } from "../regras.js";

export const rotasConsultas = Router();
rotasConsultas.use(exigirLogin);

rotasConsultas.get("/painel", (req, res) => {
  const agora = new Date();
  const agoraIso = agora.toISOString();
  const eu = req.usuario;
  const json = (lista) => lista.map((p) => paraJson(p, eu, agora));
  const avisos = avisosPara(eu, agora);
  const filtroProf = eu.admin ? "" : " AND p.professor_id = ?";
  const params = eu.admin ? [] : [eu.id];

  const proximos = buscarPrazos(`p.entregue_em IS NULL AND p.data_limite >= ?${filtroProf}`, [agoraIso, ...params]).slice(0, 8);
  const recentes = buscarPrazos(`p.entregue_em IS NOT NULL${filtroProf}`, params, "p.entregue_em DESC").slice(0, eu.admin ? 6 : 5);
  const resposta = { atrasados: json(avisos.atrasados), proximos: json(proximos), recentes: json(recentes) };

  if (eu.admin) {
    const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1).toISOString();
    resposta.totais = {
      professores: professoresAtivos().length,
      abertos: db.prepare("SELECT COUNT(*) AS n FROM prazos WHERE entregue_em IS NULL AND data_limite >= ?").get(agoraIso).n,
      atrasados: avisos.atrasados.length,
      entreguesMes: db.prepare("SELECT COUNT(*) AS n FROM prazos WHERE entregue_em >= ?").get(inicioMes).n,
    };
  } else {
    const ranking = calcularRanking("pontos", agora);
    resposta.minhaLinha = ranking.find((l) => l.professor.id === eu.id) || null;
    resposta.totalNoRanking = ranking.length;
    resposta.proximosAvisos = avisos.proximos.length;
  }
  res.json(resposta);
});

rotasConsultas.get("/pendencias", (req, res) => {
  const agora = new Date();
  const agoraIso = agora.toISOString();
  const atrasados = buscarPrazos("p.entregue_em IS NULL AND p.data_limite < ?", [agoraIso], "u.nome, p.data_limite");

  const grupos = new Map();
  for (const prazo of atrasados) {
    if (!grupos.has(prazo.professor_id)) {
      grupos.set(prazo.professor_id, { professor: { id: prazo.professor_id, nome: nomeCompleto({ nome: prazo.prof_nome, sobrenome: prazo.prof_sobrenome }) }, prazos: [] });
    }
    grupos.get(prazo.professor_id).prazos.push(paraJson(prazo, req.usuario, agora));
  }
  const semana = new Date(agora.getTime() + 7 * 86400000).toISOString();
  res.json({
    totalAtrasados: atrasados.length,
    grupos: [...grupos.values()].sort((a, b) => b.prazos.length - a.prazos.length),
    proximos: buscarPrazos("p.entregue_em IS NULL AND p.data_limite >= ? AND p.data_limite <= ?", [agoraIso, semana]).map((p) => paraJson(p, req.usuario, agora)),
  });
});

rotasConsultas.get("/ranking", (req, res) => {
  const ordem = ORDENS_RANKING[req.query.ordem] ? req.query.ordem : "pontos";
  res.json({
    ordem,
    ordens: Object.entries(ORDENS_RANKING).map(([chave, { rotulo }]) => ({ chave, rotulo })),
    linhas: calcularRanking(ordem),
    regras: {
      pontosNoPrazo: config.pontosNoPrazo,
      pontosAtrasado: config.pontosAtrasado,
      contaPrazosDoProfessor: config.rankingContaPrazosDoProfessor,
    },
  });
});

rotasConsultas.get("/avisos", (req, res) => {
  const avisos = avisosPara(req.usuario);
  res.json({ atrasados: avisos.atrasados.map((p) => paraJson(p, req.usuario)), proximos: avisos.proximos.map((p) => paraJson(p, req.usuario)) });
});

/** Lista simples de professores ativos (filtro do cronograma e formulário de prazo). */
rotasConsultas.get("/professores-ativos", (_req, res) => {
  res.json({ professores: professoresAtivos().map((p) => ({ id: p.id, nome: nomeCompleto(p) })) });
});
