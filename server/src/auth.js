// Login com cookie assinado (JWT) e funções de checagem de permissão.
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { config } from "./config.js";
import { db } from "./db.js";
import { nomeCompleto } from "./regras.js";

const COOKIE = "sessao";
const DURACAO_DIAS = 7;

export const gerarHash = (senha) => bcrypt.hashSync(senha, 10);
export const conferirSenha = (senha, hash) => bcrypt.compareSync(senha, hash);

export function usuarioPublico(u) {
  return { id: u.id, nome: nomeCompleto(u), primeiroNome: u.nome, sobrenome: u.sobrenome, email: u.email, admin: Boolean(u.admin), ativo: Boolean(u.ativo) };
}

export function iniciarSessao(res, usuario) {
  const token = jwt.sign({ id: usuario.id }, config.segredo, { expiresIn: `${DURACAO_DIAS}d` });
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.siteUrl.startsWith("https://"),
    maxAge: DURACAO_DIAS * 24 * 3600 * 1000,
  });
}

export const encerrarSessao = (res) => res.clearCookie(COOKIE);

/** Coloca req.usuario quando há uma sessão válida de uma conta ativa. */
export function lerSessao(req, _res, next) {
  const token = req.cookies?.[COOKIE];
  if (token) {
    try {
      const { id } = jwt.verify(token, config.segredo);
      const usuario = db.prepare("SELECT * FROM usuarios WHERE id = ? AND ativo = 1").get(id);
      if (usuario) req.usuario = { ...usuario, admin: usuario.admin === 1 };
    } catch {
      // token vencido ou adulterado: segue como visitante
    }
  }
  next();
}

export function exigirLogin(req, res, next) {
  if (!req.usuario) return res.status(401).json({ erro: "Entre no sistema para continuar." });
  next();
}

export function exigirAdmin(req, res, next) {
  if (!req.usuario) return res.status(401).json({ erro: "Entre no sistema para continuar." });
  if (!req.usuario.admin) return res.status(403).json({ erro: "Esta área é só para a coordenação." });
  next();
}

/**
 * Proteção contra CSRF: toda requisição que altera dados precisa do cabeçalho
 * X-Requested-With, que outro site não consegue enviar pelo navegador.
 */
export function exigirCabecalhoApi(req, res, next) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  if (req.get("X-Requested-With") !== "cronograma") {
    return res.status(403).json({ erro: "Requisição recusada." });
  }
  next();
}

/** Regras de senha: mínimo 8 caracteres, não só números, diferente do e-mail. */
export function problemaNaSenha(senha, email = "") {
  if (!senha || senha.length < 8) return "A senha precisa ter pelo menos 8 caracteres.";
  if (/^\d+$/.test(senha)) return "A senha não pode ter só números.";
  if (email && senha.toLowerCase() === email.toLowerCase()) return "A senha não pode ser igual ao e-mail.";
  if (["12345678", "senha123", "password", "qwerty123"].includes(senha.toLowerCase())) return "Essa senha é muito comum. Escolha outra.";
  return null;
}
