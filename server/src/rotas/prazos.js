import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Router } from "express";
import multer from "multer";
import { exigirAdmin, exigirLogin } from "../auth.js";
import { config } from "../config.js";
import { agoraIso, db, transacao } from "../db.js";
import { enviarAvisoDoPrazo, reiniciarLembretes } from "../email.js";
import {
  arquivosDoPrazo, buscarPrazo, buscarPrazos, compartilhadoCom, paraJson, podeCompartilhar, podeEditar, podeEntregar, podeVerArquivos,
} from "../regras.js";

export const rotasPrazos = Router();
rotasPrazos.use(exigirLogin);

export const EXTENSOES_PERMITIDAS = [
  ".pdf", ".doc", ".docx", ".odt", ".xls", ".xlsx", ".ods",
  ".ppt", ".pptx", ".odp", ".txt", ".jpg", ".jpeg", ".png", ".zip",
];

/** Valida título, instruções e data. Retorna { dados } ou { erros }. */
function validarPrazo(corpo, prazoAtual = null) {
  const erros = {};
  const titulo = String(corpo.titulo || "").trim();
  const descricao = String(corpo.descricao || "").trim();
  if (!titulo) erros.titulo = "Informe o documento que precisa ser entregue.";
  else if (titulo.length > 150) erros.titulo = "Use no máximo 150 caracteres.";
  if (descricao.length > 2000) erros.descricao = "Use no máximo 2000 caracteres.";

  const data = new Date(corpo.dataLimite);
  let dataLimite = null;
  if (!corpo.dataLimite || Number.isNaN(data.getTime())) {
    erros.dataLimite = "Informe a data e o horário do prazo.";
  } else {
    dataLimite = data.toISOString();
    const mudou = !prazoAtual || dataLimite !== prazoAtual.data_limite;
    if (mudou && data <= new Date()) erros.dataLimite = "Escolha uma data e horário no futuro.";
  }
  return Object.keys(erros).length ? { erros } : { dados: { titulo, descricao, dataLimite } };
}

function carregarPrazo(req, res, next) {
  const prazo = buscarPrazo(Number(req.params.id));
  if (!prazo) return res.status(404).json({ erro: "Prazo não encontrado." });
  req.prazo = prazo;
  next();
}

/** O multer lê o nome do arquivo como latin1; navegadores mandam UTF-8. Corrige "PlanejamentoÂº" → "Planejamentoº". */
function corrigirAcentos(nome) {
  const convertido = Buffer.from(nome, "latin1").toString("utf8");
  return convertido.includes("�") ? nome : convertido;
}

function apagarArquivo(relativo) {
  if (!relativo) return;
  fs.rm(path.join(config.pastaArquivos, relativo), { force: true }, () => {});
}

// ---- lista do mês (cronograma) ---------------------------------------------

rotasPrazos.get("/", (req, res) => {
  const [ano, mes] = String(req.query.mes || "").split("-").map(Number);
  const hoje = new Date();
  const a = ano > 1999 && mes >= 1 && mes <= 12 ? ano : hoje.getFullYear();
  const m = ano > 1999 && mes >= 1 && mes <= 12 ? mes : hoje.getMonth() + 1;

  // Pega uma janela folgada (fuso horário) e o navegador separa por dia.
  const inicio = new Date(Date.UTC(a, m - 1, 1) - 2 * 86400000).toISOString();
  const fim = new Date(Date.UTC(a, m, 1) + 2 * 86400000).toISOString();
  let onde = "p.data_limite >= ? AND p.data_limite < ?";
  const parametros = [inicio, fim];
  const professor = Number(req.query.professor);
  if (professor) {
    onde += " AND p.professor_id = ?";
    parametros.push(professor);
  }
  res.json({ prazos: buscarPrazos(onde, parametros).map((p) => paraJson(p, req.usuario)) });
});

// ---- criar ------------------------------------------------------------------

rotasPrazos.post("/", async (req, res) => {
  const { dados, erros } = validarPrazo(req.body || {});
  const errosTodos = { ...erros };

  let destinatarios = [req.usuario.id];
  if (req.usuario.admin) {
    const ids = [...new Set((req.body.professores || []).map(Number).filter(Boolean))];
    const validos = ids.length
      ? db.prepare(`SELECT id FROM usuarios WHERE admin = 0 AND ativo = 1 AND id IN (${ids.map(() => "?").join(",")})`).all(...ids).map((u) => u.id)
      : [];
    if (!validos.length) errosTodos.professores = "Escolha pelo menos um professor.";
    destinatarios = validos;
  }
  if (Object.keys(errosTodos).length) return res.status(400).json({ erros: errosTodos });

  const inserir = db.prepare("INSERT INTO prazos (professor_id, titulo, descricao, data_limite, criado_por) VALUES (?, ?, ?, ?, ?)");
  const ids = transacao(() =>
    destinatarios.map((professorId) => Number(inserir.run(professorId, dados.titulo, dados.descricao, dados.dataLimite, req.usuario.id).lastInsertRowid)),
  );

  let avisados = 0;
  let falhaEmail = false;
  if (req.usuario.admin) {
    for (const id of ids) {
      try {
        if (await enviarAvisoDoPrazo(buscarPrazo(id), "novo")) avisados++;
      } catch (erro) {
        falhaEmail = true;
        console.error("Falha ao enviar aviso de novo prazo:", erro.message);
        break;
      }
    }
  }
  res.status(201).json({ ids, avisados, falhaEmail });
});

// ---- detalhe, editar, excluir ------------------------------------------------

function arquivosJson(prazo) {
  return arquivosDoPrazo(prazo.id).map((a) => ({
    id: a.id,
    nome: a.nome,
    tamanho: a.tamanho,
    enviadoEm: a.enviado_em,
    noPrazo: a.enviado_em <= prazo.data_limite,
  }));
}

/**
 * Detalhe do prazo. Quem não pode abrir os arquivos vê só quantos são,
 * sem os nomes (um nome como "Notas 7ºA.xlsx" já diz algo sobre o conteúdo).
 */
const detalheJson = (prazoId, usuario) => {
  const prazo = buscarPrazo(prazoId);
  const arquivos = arquivosJson(prazo);
  const podeVer = podeVerArquivos(prazo, usuario);
  return {
    ...paraJson(prazo, usuario),
    totalArquivos: arquivos.length,
    arquivos: podeVer ? arquivos : [],
    podeVerArquivos: podeVer,
    podeCompartilhar: podeCompartilhar(prazo, usuario),
    compartilhadoCom: podeVer ? compartilhadoCom(prazo.id) : [],
  };
};

rotasPrazos.get("/:id", carregarPrazo, (req, res) => {
  res.json({ prazo: detalheJson(req.prazo.id, req.usuario) });
});

rotasPrazos.put("/:id", carregarPrazo, (req, res) => {
  const prazo = req.prazo;
  if (!podeEditar(prazo, req.usuario)) return res.status(403).json({ erro: "Só a coordenação pode alterar este prazo." });

  const { dados, erros } = validarPrazo(req.body || {}, prazo);
  const errosTodos = { ...erros };
  let professorId = prazo.professor_id;
  if (req.usuario.admin && req.body.professor) {
    const escolhido = db.prepare("SELECT id FROM usuarios WHERE id = ? AND admin = 0 AND ativo = 1").get(Number(req.body.professor));
    if (!escolhido) errosTodos.professor = "Escolha um professor ativo.";
    else professorId = escolhido.id;
  }
  if (Object.keys(errosTodos).length) return res.status(400).json({ erros: errosTodos });

  db.prepare("UPDATE prazos SET professor_id = ?, titulo = ?, descricao = ?, data_limite = ?, atualizado_em = ? WHERE id = ?")
    .run(professorId, dados.titulo, dados.descricao, dados.dataLimite, agoraIso(), prazo.id);
  if (dados.dataLimite !== prazo.data_limite) reiniciarLembretes(prazo.id);
  res.json({ prazo: detalheJson(prazo.id, req.usuario) });
});

rotasPrazos.delete("/:id", carregarPrazo, (req, res) => {
  if (!podeEditar(req.prazo, req.usuario)) return res.status(403).json({ erro: "Você não pode excluir este prazo." });
  const arquivos = arquivosDoPrazo(req.prazo.id);
  db.prepare("DELETE FROM prazos WHERE id = ?").run(req.prazo.id); // apaga os registros de arquivos junto
  arquivos.forEach((a) => apagarArquivo(a.caminho));
  res.json({ ok: true });
});

// ---- entrega (vários arquivos por prazo) ---------------------------------------

export const MAX_ARQUIVOS_POR_ENVIO = 10;
export const MAX_ARQUIVOS_POR_PRAZO = 20;

/**
 * A data da entrega é a do arquivo mais recente: mandar um arquivo a mais depois
 * do prazo deixa a entrega atrasada. Sem nenhum arquivo, o prazo volta a "não entregue".
 */
function recalcularEntrega(prazoId) {
  const { ultimo } = db.prepare("SELECT MAX(enviado_em) AS ultimo FROM arquivos WHERE prazo_id = ?").get(prazoId);
  if (ultimo) {
    db.prepare("UPDATE prazos SET entregue_em = ?, atualizado_em = ? WHERE id = ?").run(ultimo, agoraIso(), prazoId);
  } else {
    db.prepare("UPDATE prazos SET entregue_em = NULL, observacao = '', atualizado_em = ? WHERE id = ?").run(agoraIso(), prazoId);
    reiniciarLembretes(prazoId);
  }
}

const upload = multer({
  storage: multer.diskStorage({
    destination(req, _arquivo, cb) {
      const pasta = path.join(config.pastaArquivos, "prazos", String(req.prazo.professor_id));
      fs.mkdirSync(pasta, { recursive: true });
      cb(null, pasta);
    },
    filename(_req, arquivo, cb) {
      cb(null, crypto.randomUUID().replace(/-/g, "") + path.extname(arquivo.originalname).toLowerCase());
    },
  }),
  limits: { fileSize: config.tamanhoMaximoArquivoMB * 1024 * 1024, files: MAX_ARQUIVOS_POR_ENVIO },
  fileFilter(_req, arquivo, cb) {
    const ok = EXTENSOES_PERMITIDAS.includes(path.extname(arquivo.originalname).toLowerCase());
    cb(ok ? null : Object.assign(new Error("EXTENSAO"), { arquivo: corrigirAcentos(arquivo.originalname) }), ok);
  },
});

function receberArquivos(req, res, next) {
  upload.array("arquivos", MAX_ARQUIVOS_POR_ENVIO)(req, res, (erro) => {
    if (!erro) return next();
    if (erro.code === "LIMIT_FILE_SIZE") {
      return res.status(400).json({ erro: `Um dos arquivos passa de ${config.tamanhoMaximoArquivoMB} MB. Compacte ou divida antes de enviar.` });
    }
    if (erro.code === "LIMIT_FILE_COUNT" || erro.code === "LIMIT_UNEXPECTED_FILE") {
      return res.status(400).json({ erro: `Envie no máximo ${MAX_ARQUIVOS_POR_ENVIO} arquivos de cada vez.` });
    }
    if (erro.message === "EXTENSAO") {
      const aceitos = EXTENSOES_PERMITIDAS.map((e) => e.slice(1)).join(", ");
      return res.status(400).json({ erro: `“${erro.arquivo}” não é um tipo de arquivo aceito. Nada foi enviado. Aceitos: ${aceitos}.` });
    }
    next(erro);
  });
}

rotasPrazos.post("/:id/entrega", carregarPrazo, (req, res, next) => {
  if (!podeEntregar(req.prazo, req.usuario)) return res.status(403).json({ erro: "Só o professor deste prazo pode enviar a entrega." });
  next();
}, receberArquivos, (req, res) => {
  const novos = req.files || [];
  if (!novos.length) return res.status(400).json({ erro: "Escolha pelo menos um arquivo." });

  const jaTem = db.prepare("SELECT COUNT(*) AS n FROM arquivos WHERE prazo_id = ?").get(req.prazo.id).n;
  if (jaTem + novos.length > MAX_ARQUIVOS_POR_PRAZO) {
    novos.forEach((f) => fs.rm(f.path, { force: true }, () => {}));
    const resta = MAX_ARQUIVOS_POR_PRAZO - jaTem;
    return res.status(400).json({
      erro: `Cada prazo aceita até ${MAX_ARQUIVOS_POR_PRAZO} arquivos. ${resta > 0 ? `Você ainda pode enviar ${resta}.` : "Remova algum antes de enviar outro."}`,
    });
  }

  const agora = agoraIso();
  const inserir = db.prepare("INSERT INTO arquivos (prazo_id, caminho, nome, tamanho, enviado_em) VALUES (?, ?, ?, ?, ?)");
  transacao(() => {
    for (const f of novos) {
      inserir.run(req.prazo.id, path.relative(config.pastaArquivos, f.path), corrigirAcentos(f.originalname).slice(0, 255), f.size, agora);
    }
    const observacao = String(req.body.observacao || "").trim();
    if (observacao) db.prepare("UPDATE prazos SET observacao = ? WHERE id = ?").run(observacao.slice(0, 2000), req.prazo.id);
    recalcularEntrega(req.prazo.id);
  });

  const prazo = detalheJson(req.prazo.id, req.usuario);
  res.json({ prazo, enviados: novos.length, noPrazo: prazo.status === "entregue_no_prazo" });
});

/** Coordenação desfaz a entrega inteira (todos os arquivos). */
rotasPrazos.delete("/:id/entrega", exigirAdmin, carregarPrazo, (req, res) => {
  const arquivos = arquivosDoPrazo(req.prazo.id);
  transacao(() => {
    db.prepare("DELETE FROM arquivos WHERE prazo_id = ?").run(req.prazo.id);
    recalcularEntrega(req.prazo.id);
  });
  arquivos.forEach((a) => apagarArquivo(a.caminho));
  res.json({ prazo: detalheJson(req.prazo.id, req.usuario) });
});

function carregarArquivo(req, res, next) {
  const arquivo = db.prepare("SELECT * FROM arquivos WHERE id = ? AND prazo_id = ?").get(Number(req.params.arquivoId), req.prazo.id);
  if (!arquivo) return res.status(404).json({ erro: "Arquivo não encontrado." });
  req.arquivo = arquivo;
  next();
}

rotasPrazos.get("/:id/arquivos/:arquivoId", carregarPrazo, carregarArquivo, (req, res) => {
  if (!podeVerArquivos(req.prazo, req.usuario)) {
    return res.status(403).json({ erro: "Este arquivo é só do professor e da coordenação. Peça para o professor compartilhar com você." });
  }
  const caminho = path.join(config.pastaArquivos, req.arquivo.caminho);
  if (!fs.existsSync(caminho)) return res.status(404).json({ erro: "O arquivo não foi encontrado no servidor." });
  res.download(caminho, req.arquivo.nome);
});

/** Remove um arquivo enviado por engano (o próprio professor ou a coordenação). */
rotasPrazos.delete("/:id/arquivos/:arquivoId", carregarPrazo, carregarArquivo, (req, res) => {
  if (!podeEntregar(req.prazo, req.usuario) && !req.usuario.admin) {
    return res.status(403).json({ erro: "Você não pode remover arquivos deste prazo." });
  }
  transacao(() => {
    db.prepare("DELETE FROM arquivos WHERE id = ?").run(req.arquivo.id);
    recalcularEntrega(req.prazo.id);
  });
  apagarArquivo(req.arquivo.caminho);
  res.json({ prazo: detalheJson(req.prazo.id, req.usuario) });
});

// ---- compartilhar os arquivos com outros professores ---------------------------

/** Troca a lista de professores que podem abrir os arquivos deste prazo. */
rotasPrazos.put("/:id/compartilhamento", carregarPrazo, (req, res) => {
  if (!podeCompartilhar(req.prazo, req.usuario)) {
    return res.status(403).json({ erro: "Só o professor deste prazo ou a coordenação podem escolher com quem compartilhar." });
  }
  const pedidos = [...new Set((req.body?.professores || []).map(Number).filter(Boolean))]
    .filter((id) => id !== req.prazo.professor_id); // o dono já vê
  const validos = pedidos.length
    ? db.prepare(`SELECT id FROM usuarios WHERE admin = 0 AND ativo = 1 AND id IN (${pedidos.map(() => "?").join(",")})`).all(...pedidos).map((u) => u.id)
    : [];

  transacao(() => {
    db.prepare("DELETE FROM compartilhamentos WHERE prazo_id = ?").run(req.prazo.id);
    const inserir = db.prepare("INSERT INTO compartilhamentos (prazo_id, professor_id) VALUES (?, ?)");
    for (const id of validos) inserir.run(req.prazo.id, id);
  });
  res.json({ prazo: detalheJson(req.prazo.id, req.usuario) });
});
