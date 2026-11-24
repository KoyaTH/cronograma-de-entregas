// Regras de negócio: situação dos prazos, permissões, ranking, avisos.
import { config } from "./config.js";
import { db } from "./db.js";

export const STATUS = {
  entregue_no_prazo: "Entregue no prazo",
  entregue_atrasado: "Entregue com atraso",
  atrasado: "Atrasado",
  proximo: "Prazo chegando",
  pendente: "Pendente",
};

const HORA = 3600 * 1000;

export const nomeCompleto = (u) => [u.nome, u.sobrenome].filter(Boolean).join(" ");

/** Situação do prazo. O horário é exato: 1 minuto depois já é atraso. */
export function statusDoPrazo(prazo, agora = new Date()) {
  const limite = new Date(prazo.data_limite);
  if (prazo.entregue_em) {
    return new Date(prazo.entregue_em) <= limite ? "entregue_no_prazo" : "entregue_atrasado";
  }
  if (agora > limite) return "atrasado";
  if (limite - agora <= config.lembreteAntecedenciaHoras * HORA) return "proximo";
  return "pendente";
}

export const criadoPeloAdmin = (p) => p.criado_por == null || p.criador_admin === 1;

// ---------------------------------------------------------------------------
// Consultas
// ---------------------------------------------------------------------------

const SELECT_PRAZO = `
  SELECT p.*,
         u.nome AS prof_nome, u.sobrenome AS prof_sobrenome, u.email AS prof_email, u.ativo AS prof_ativo,
         c.nome AS criador_nome, c.sobrenome AS criador_sobrenome, c.admin AS criador_admin
    FROM prazos p
    JOIN usuarios u ON u.id = p.professor_id
    LEFT JOIN usuarios c ON c.id = p.criado_por`;

export function buscarPrazos(onde = "1 = 1", parametros = [], ordem = "p.data_limite") {
  return db.prepare(`${SELECT_PRAZO} WHERE ${onde} ORDER BY ${ordem}`).all(...parametros);
}

export function buscarPrazo(id) {
  return db.prepare(`${SELECT_PRAZO} WHERE p.id = ?`).get(id);
}

export function arquivosDoPrazo(prazoId) {
  return db.prepare("SELECT * FROM arquivos WHERE prazo_id = ? ORDER BY enviado_em, id").all(prazoId);
}

export function professoresAtivos() {
  return db.prepare("SELECT * FROM usuarios WHERE admin = 0 AND ativo = 1 ORDER BY nome, sobrenome").all();
}

// ---------------------------------------------------------------------------
// Permissões
// ---------------------------------------------------------------------------

/** Admin edita qualquer prazo. Professor só edita o que ele mesmo criou e ainda não entregou. */
export function podeEditar(prazo, usuario) {
  if (usuario.admin) return true;
  return prazo.professor_id === usuario.id && prazo.criado_por === usuario.id && !prazo.entregue_em;
}

export const podeEntregar = (prazo, usuario) => prazo.professor_id === usuario.id;

/** Quem decide com quem os arquivos são compartilhados: o professor do prazo e a coordenação. */
export const podeCompartilhar = (prazo, usuario) => usuario.admin || prazo.professor_id === usuario.id;

/** Abrir os arquivos: o professor do prazo, a coordenação e quem ele escolheu. */
export function podeVerArquivos(prazo, usuario) {
  if (podeCompartilhar(prazo, usuario)) return true;
  return Boolean(db.prepare("SELECT 1 FROM compartilhamentos WHERE prazo_id = ? AND professor_id = ?").get(prazo.id, usuario.id));
}

export function compartilhadoCom(prazoId) {
  return db.prepare(`
    SELECT u.id, u.nome, u.sobrenome FROM compartilhamentos c JOIN usuarios u ON u.id = c.professor_id
     WHERE c.prazo_id = ? AND u.ativo = 1 ORDER BY u.nome, u.sobrenome
  `).all(prazoId).map((u) => ({ id: u.id, nome: nomeCompleto(u) }));
}

// ---------------------------------------------------------------------------
// Formato enviado para o navegador
// ---------------------------------------------------------------------------

export function paraJson(prazo, usuario, agora = new Date()) {
  const status = statusDoPrazo(prazo, agora);
  const json = {
    id: prazo.id,
    titulo: prazo.titulo,
    descricao: prazo.descricao,
    dataLimite: prazo.data_limite,
    entregueEm: prazo.entregue_em,
    status,
    statusRotulo: STATUS[status],
    criadoPeloAdmin: criadoPeloAdmin(prazo),
    criadoPor: prazo.criador_nome ? nomeCompleto({ nome: prazo.criador_nome, sobrenome: prazo.criador_sobrenome }) : null,
    professor: { id: prazo.professor_id, nome: nomeCompleto({ nome: prazo.prof_nome, sobrenome: prazo.prof_sobrenome }), primeiroNome: prazo.prof_nome },
    observacao: prazo.observacao,
  };
  if (usuario) {
    json.podeEditar = podeEditar(prazo, usuario);
    json.podeEntregar = podeEntregar(prazo, usuario);
  }
  return json;
}

// ---------------------------------------------------------------------------
// Ranking
// ---------------------------------------------------------------------------

export const ORDENS_RANKING = {
  pontos: { rotulo: "Pontos", chave: (l) => [l.pontos, l.percentualNoPrazo ?? 0, l.entregas] },
  entregas: { rotulo: "Mais entregas", chave: (l) => [l.entregas, l.pontos, l.percentualNoPrazo ?? 0] },
  percentual: { rotulo: "% no prazo", chave: (l) => [l.percentualNoPrazo ?? 0, l.entregas, l.pontos] },
};

function compararChaves(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return b[i] - a[i];
  return 0;
}

export function calcularRanking(ordem = "pontos", agora = new Date()) {
  const linhas = new Map(
    professoresAtivos().map((p) => [p.id, {
      professor: { id: p.id, nome: nomeCompleto(p) },
      noPrazo: 0, atrasadosEntregues: 0, vencidosPendentes: 0, emAberto: 0,
    }]),
  );

  for (const prazo of buscarPrazos("u.admin = 0 AND u.ativo = 1")) {
    if (!config.rankingContaPrazosDoProfessor && !criadoPeloAdmin(prazo)) continue;
    const linha = linhas.get(prazo.professor_id);
    const status = statusDoPrazo(prazo, agora);
    if (status === "entregue_no_prazo") linha.noPrazo++;
    else if (status === "entregue_atrasado") linha.atrasadosEntregues++;
    else if (status === "atrasado") linha.vencidosPendentes++;
    else linha.emAberto++;
  }

  const resultado = [...linhas.values()].map((l) => {
    const entregas = l.noPrazo + l.atrasadosEntregues;
    const base = entregas + l.vencidosPendentes;
    return {
      ...l,
      entregas,
      pontos: l.noPrazo * config.pontosNoPrazo + l.atrasadosEntregues * config.pontosAtrasado,
      // % cumprido no horário, entre o que já venceu ou já foi entregue.
      percentualNoPrazo: base === 0 ? null : Math.round((100 * l.noPrazo) / base),
    };
  });

  const { chave } = ORDENS_RANKING[ordem] || ORDENS_RANKING.pontos;
  const chaveCompleta = (l) => [...chave(l), -l.vencidosPendentes];
  resultado.sort((a, b) => compararChaves(chaveCompleta(a), chaveCompleta(b)) || a.professor.nome.localeCompare(b.professor.nome));

  // Empate na chave escolhida divide a mesma posição.
  resultado.forEach((linha, i) => {
    const anterior = resultado[i - 1];
    linha.posicao = anterior && compararChaves(chaveCompleta(anterior), chaveCompleta(linha)) === 0 ? anterior.posicao : i + 1;
  });
  return resultado;
}

// ---------------------------------------------------------------------------
// Avisos dentro do sistema (sininho)
// ---------------------------------------------------------------------------

/** Professor vê os próprios prazos; admin vê os de todos. */
export function avisosPara(usuario, agora = new Date()) {
  const limite = new Date(agora.getTime() + config.lembreteAntecedenciaHoras * HORA).toISOString();
  let onde = "p.entregue_em IS NULL AND p.data_limite <= ?";
  const parametros = [limite];
  if (!usuario.admin) {
    onde += " AND p.professor_id = ?";
    parametros.push(usuario.id);
  }
  const abertos = buscarPrazos(onde, parametros);
  const agoraIso = agora.toISOString();
  return {
    atrasados: abertos.filter((p) => p.data_limite < agoraIso),
    proximos: abertos.filter((p) => p.data_limite >= agoraIso),
  };
}
