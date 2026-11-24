// Envio de e-mails. Com Gmail configurado no .env, envia de verdade;
// sem isso, salva cada mensagem como arquivo .eml em dados/emails_enviados/.
import fs from "node:fs";
import path from "node:path";
import nodemailer from "nodemailer";
import { config } from "./config.js";
import { db } from "./db.js";
import { nomeCompleto, statusDoPrazo } from "./regras.js";

let transporte = null;
let caixaDeTeste = null; // usado pelos testes automáticos

export function usarCaixaDeTeste() {
  caixaDeTeste = [];
  return caixaDeTeste;
}

function obterTransporte() {
  if (transporte) return transporte;
  if (config.email.real) {
    transporte = nodemailer.createTransport({
      host: config.email.host,
      port: config.email.porta,
      secure: config.email.porta === 465,
      requireTLS: config.email.tls,
      auth: { user: config.email.usuario, pass: config.email.senha },
      pool: true, // reaproveita a conexão quando sai mais de um e-mail
      connectionTimeout: 20000,
    });
  } else {
    const gerador = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: "windows" });
    transporte = {
      async sendMail(mensagem) {
        const { message } = await gerador.sendMail(mensagem);
        fs.mkdirSync(config.pastaEmails, { recursive: true });
        const nome = `${new Date().toISOString().replace(/[:.]/g, "-")}-${Math.random().toString(36).slice(2, 8)}.eml`;
        fs.writeFileSync(path.join(config.pastaEmails, nome), message);
      },
    };
  }
  return transporte;
}

export async function enviarEmail({ para, assunto, texto }) {
  const mensagem = { from: config.email.remetente, to: para, subject: assunto, text: texto };
  if (caixaDeTeste) {
    caixaDeTeste.push(mensagem);
    return;
  }
  await obterTransporte().sendMail(mensagem);
}

export const emailFicticio = (endereco) => {
  const e = (endereco || "").toLowerCase().replace(/\.$/, "");
  return config.dominiosFicticios.some((d) => e.endsWith(d));
};

// ---------------------------------------------------------------------------
// Texto dos avisos
// ---------------------------------------------------------------------------

const ASSUNTOS = { novo: "Novo prazo", proximo: "Prazo chegando", atrasado: "Prazo vencido" };
const ABERTURAS = {
  novo: "A coordenação cadastrou um novo prazo para você.",
  proximo: "O prazo abaixo está chegando e ainda não recebemos sua entrega.",
  atrasado: "O prazo abaixo já venceu e a entrega ainda não foi feita.",
};

export function formatarDataHora(iso) {
  const data = new Intl.DateTimeFormat("pt-BR", {
    timeZone: config.fusoHorario, weekday: "long", day: "2-digit", month: "2-digit", year: "numeric",
  }).format(new Date(iso));
  const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: config.fusoHorario, hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  return `${data.charAt(0).toUpperCase()}${data.slice(1)} às ${hora}`;
}

function textoDoAviso(prazo, tipo) {
  const linhas = [
    `Olá, ${nomeCompleto({ nome: prazo.prof_nome, sobrenome: prazo.prof_sobrenome })}.`,
    "",
    ABERTURAS[tipo],
    "",
    `Documento: ${prazo.titulo}`,
    `Prazo: ${formatarDataHora(prazo.data_limite)}`,
  ];
  if (prazo.descricao) linhas.push(`Instruções: ${prazo.descricao}`);
  linhas.push("", "Para enviar o arquivo, acesse:", `${config.siteUrl}/prazos/${prazo.id}`, "", "—", "Mensagem automática do Cronograma de Entregas. Não responda este e-mail.");
  return linhas.join("\n");
}

/** Envia o aviso do tipo pedido uma única vez por prazo. Retorna true se enviou. */
export async function enviarAvisoDoPrazo(prazo, tipo) {
  if (!prazo.prof_email || emailFicticio(prazo.prof_email)) return false;
  const { changes } = db.prepare("INSERT OR IGNORE INTO lembretes (prazo_id, tipo) VALUES (?, ?)").run(prazo.id, tipo);
  if (changes === 0) return false; // já enviado antes
  try {
    await enviarEmail({ para: prazo.prof_email, assunto: `${ASSUNTOS[tipo]}: ${prazo.titulo}`, texto: textoDoAviso(prazo, tipo) });
  } catch (erro) {
    db.prepare("DELETE FROM lembretes WHERE prazo_id = ? AND tipo = ?").run(prazo.id, tipo); // tenta de novo depois
    throw erro;
  }
  return true;
}

/** Quando a data do prazo muda, os avisos de "chegando" e "vencido" podem sair de novo. */
export function reiniciarLembretes(prazoId) {
  db.prepare("DELETE FROM lembretes WHERE prazo_id = ? AND tipo IN ('proximo', 'atrasado')").run(prazoId);
}

/** Procura prazos perto de vencer ou vencidos e avisa os professores. Pode rodar quantas vezes quiser. */
export async function enviarLembretes(agora = new Date()) {
  const limite = new Date(agora.getTime() + config.lembreteAntecedenciaHoras * 3600 * 1000).toISOString();
  const abertos = db.prepare(`
    SELECT p.*, u.nome AS prof_nome, u.sobrenome AS prof_sobrenome, u.email AS prof_email
      FROM prazos p JOIN usuarios u ON u.id = p.professor_id
     WHERE p.entregue_em IS NULL AND p.data_limite <= ? AND u.ativo = 1
  `).all(limite);

  const enviados = { proximo: 0, atrasado: 0 };
  for (const prazo of abertos) {
    const tipo = statusDoPrazo(prazo, agora) === "atrasado" ? "atrasado" : "proximo";
    if (await enviarAvisoDoPrazo(prazo, tipo)) enviados[tipo]++;
  }
  return enviados;
}
