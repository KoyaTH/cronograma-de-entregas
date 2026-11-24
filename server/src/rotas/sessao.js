import { Router } from "express";
import { conferirSenha, encerrarSessao, exigirLogin, gerarHash, iniciarSessao, problemaNaSenha, usuarioPublico } from "../auth.js";
import { db } from "../db.js";
import { minutosBloqueado, registrarFalha, registrarSucesso } from "../limite-login.js";
import { avisosPara } from "../regras.js";

export const rotasSessao = Router();

// Conferir a senha contra um hash falso quando o e-mail não existe deixa a resposta
// com o mesmo tempo, então ninguém descobre quais e-mails têm conta pelo relógio.
const HASH_FALSO = gerarHash("conta-que-nao-existe");

const mensagemBloqueio = (minutos) =>
  `Muitas tentativas erradas. Por segurança, o login está bloqueado por ${minutos} min. Se esqueceu a senha, peça para a coordenação redefinir.`;

rotasSessao.post("/entrar", (req, res) => {
  const email = String(req.body?.email || "").trim();
  const senha = String(req.body?.senha || "");

  const bloqueio = minutosBloqueado(email, req.ip);
  if (bloqueio) return res.status(429).json({ erro: mensagemBloqueio(bloqueio) });

  const usuario = db.prepare("SELECT * FROM usuarios WHERE email = ? AND ativo = 1").get(email);
  const senhaCerta = conferirSenha(senha, usuario?.senha_hash || HASH_FALSO);
  if (!usuario || !senhaCerta) {
    const restam = registrarFalha(email, req.ip);
    if (restam === 0) return res.status(429).json({ erro: mensagemBloqueio(15) });
    let erro = "E-mail ou senha incorretos. Confira e tente de novo.";
    if (restam <= 2) erro += ` Depois de mais ${restam} tentativa${restam > 1 ? "s" : ""} errada${restam > 1 ? "s" : ""}, o login fica bloqueado por 15 minutos.`;
    return res.status(400).json({ erro });
  }
  registrarSucesso(email);
  iniciarSessao(res, usuario);
  res.json({ usuario: usuarioPublico(usuario) });
});

rotasSessao.post("/sair", (_req, res) => {
  encerrarSessao(res);
  res.json({ ok: true });
});

rotasSessao.get("/eu", (req, res) => {
  if (!req.usuario) return res.json({ usuario: null });
  const avisos = avisosPara(req.usuario);
  res.json({
    usuario: usuarioPublico(req.usuario),
    avisos: { total: avisos.atrasados.length + avisos.proximos.length, temAtrasados: avisos.atrasados.length > 0 },
  });
});

rotasSessao.post("/senha", exigirLogin, (req, res) => {
  const { atual = "", nova = "", confirmacao = "" } = req.body || {};
  // A tela de trocar senha também conta tentativas: impede adivinhar a senha atual de quem deixou o computador logado.
  const bloqueio = minutosBloqueado(req.usuario.email, req.ip);
  if (bloqueio) return res.status(429).json({ erros: { atual: mensagemBloqueio(bloqueio) } });

  const erros = {};
  if (!conferirSenha(String(atual), req.usuario.senha_hash)) {
    registrarFalha(req.usuario.email, req.ip);
    erros.atual = "A senha atual está incorreta.";
  }
  const problema = problemaNaSenha(String(nova), req.usuario.email);
  if (problema) erros.nova = problema;
  else if (nova !== confirmacao) erros.confirmacao = "As duas senhas novas não são iguais.";
  if (Object.keys(erros).length) return res.status(400).json({ erros });

  db.prepare("UPDATE usuarios SET senha_hash = ? WHERE id = ?").run(gerarHash(nova), req.usuario.id);
  res.json({ ok: true });
});
