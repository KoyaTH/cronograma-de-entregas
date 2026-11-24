// Cadastro de professores (só coordenação).
import { Router } from "express";
import { exigirAdmin, gerarHash, problemaNaSenha, usuarioPublico } from "../auth.js";
import { db } from "../db.js";

export const rotasProfessores = Router();
rotasProfessores.use(exigirAdmin);

const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validar(corpo, atual = null) {
  const erros = {};
  const nome = String(corpo.nome || "").trim();
  const sobrenome = String(corpo.sobrenome || "").trim();
  const email = String(corpo.email || "").trim().toLowerCase();
  const senha = String(corpo.senha || "");

  if (!nome) erros.nome = "Informe o nome.";
  if (!EMAIL_VALIDO.test(email)) erros.email = "Informe um e-mail válido.";
  else if (db.prepare("SELECT id FROM usuarios WHERE email = ? AND id <> ?").get(email, atual?.id ?? 0)) {
    erros.email = "Já existe uma conta com este e-mail.";
  }
  if (!atual || senha) {
    const problema = problemaNaSenha(senha, email);
    if (problema) erros.senha = problema;
  }
  return { erros, dados: { nome, sobrenome, email, senha } };
}

rotasProfessores.get("/", (_req, res) => {
  const agora = new Date().toISOString();
  const lista = db.prepare(`
    SELECT u.*,
      (SELECT COUNT(*) FROM prazos p WHERE p.professor_id = u.id AND p.entregue_em IS NULL AND p.data_limite >= ?) AS abertos,
      (SELECT COUNT(*) FROM prazos p WHERE p.professor_id = u.id AND p.entregue_em IS NULL AND p.data_limite < ?) AS atrasados,
      (SELECT COUNT(*) FROM prazos p WHERE p.professor_id = u.id AND p.entregue_em IS NOT NULL) AS entregues
    FROM usuarios u WHERE u.admin = 0 ORDER BY u.ativo DESC, u.nome, u.sobrenome
  `).all(agora, agora);
  res.json({
    professores: lista.map((u) => ({ ...usuarioPublico(u), abertos: u.abertos, atrasados: u.atrasados, entregues: u.entregues })),
  });
});

rotasProfessores.get("/:id", (req, res) => {
  const u = db.prepare("SELECT * FROM usuarios WHERE id = ? AND admin = 0").get(Number(req.params.id));
  if (!u) return res.status(404).json({ erro: "Professor não encontrado." });
  res.json({ professor: usuarioPublico(u) });
});

rotasProfessores.post("/", (req, res) => {
  const { erros, dados } = validar(req.body || {});
  if (Object.keys(erros).length) return res.status(400).json({ erros });
  const { lastInsertRowid } = db.prepare("INSERT INTO usuarios (nome, sobrenome, email, senha_hash) VALUES (?, ?, ?, ?)")
    .run(dados.nome, dados.sobrenome, dados.email, gerarHash(dados.senha));
  res.status(201).json({ professor: usuarioPublico(db.prepare("SELECT * FROM usuarios WHERE id = ?").get(Number(lastInsertRowid))) });
});

rotasProfessores.put("/:id", (req, res) => {
  const atual = db.prepare("SELECT * FROM usuarios WHERE id = ? AND admin = 0").get(Number(req.params.id));
  if (!atual) return res.status(404).json({ erro: "Professor não encontrado." });
  const { erros, dados } = validar(req.body || {}, atual);
  if (Object.keys(erros).length) return res.status(400).json({ erros });

  const ativo = req.body.ativo === undefined ? atual.ativo : req.body.ativo ? 1 : 0;
  const hash = dados.senha ? gerarHash(dados.senha) : atual.senha_hash;
  db.prepare("UPDATE usuarios SET nome = ?, sobrenome = ?, email = ?, ativo = ?, senha_hash = ? WHERE id = ?")
    .run(dados.nome, dados.sobrenome, dados.email, ativo, hash, atual.id);
  res.json({ professor: usuarioPublico(db.prepare("SELECT * FROM usuarios WHERE id = ?").get(atual.id)) });
});
