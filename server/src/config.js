// Configurações lidas do arquivo .env na raiz do projeto (veja .env.example).
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ARQUIVO_ENV = path.join(RAIZ, ".env");
dotenv.config({ path: ARQUIVO_ENV, quiet: true });

export const TAMANHO_MINIMO_CHAVE = 32;

/**
 * A chave secreta assina os logins. Não existe chave padrão: se o .env não tiver
 * uma (ou tiver uma curta demais), o servidor cria uma aleatória e grava no .env.
 * Quem tiver a chave consegue se passar por qualquer usuário, então ela nunca vai
 * para o Git (o .env está no .gitignore).
 */
export function garantirChaveSecreta(arquivoEnv = ARQUIVO_ENV, ambiente = process.env) {
  const atual = ambiente.SECRET_KEY || "";
  if (atual.length >= TAMANHO_MINIMO_CHAVE) return { chave: atual, criada: false };

  const nova = crypto.randomBytes(48).toString("base64url");
  let conteudo = fs.existsSync(arquivoEnv) ? fs.readFileSync(arquivoEnv, "utf8") : "";
  if (/^SECRET_KEY=.*$/m.test(conteudo)) {
    conteudo = conteudo.replace(/^SECRET_KEY=.*$/m, `SECRET_KEY=${nova}`);
  } else {
    conteudo = `${conteudo}${conteudo && !conteudo.endsWith("\n") ? "\n" : ""}SECRET_KEY=${nova}\n`;
  }
  fs.writeFileSync(arquivoEnv, conteudo, "utf8");
  ambiente.SECRET_KEY = nova;
  return { chave: nova, criada: true };
}

const chaveSecreta = garantirChaveSecreta();
if (chaveSecreta.criada) {
  console.log("Criei uma chave secreta nova e salvei no .env. (Quem estava logado vai precisar entrar de novo.)");
}

const env = process.env;
const bool = (valor, padrao) => (valor === undefined || valor === "" ? padrao : ["1", "true", "sim", "yes"].includes(valor.toLowerCase()));

const emailUsuario = env.EMAIL_HOST_USER || "";
const emailSenha = (env.EMAIL_HOST_PASSWORD || "").replace(/\s/g, "");
const emailReal = Boolean(env.EMAIL_HOST && emailUsuario && emailSenha);

export const config = {
  porta: Number(env.PORTA || 3000),
  siteUrl: (env.SITE_URL || `http://localhost:${env.PORTA || 3000}`).replace(/\/$/, ""),
  segredo: chaveSecreta.chave,
  // Atrás de um túnel/proxy (Cloudflare, Render…), o IP real do visitante vem num cabeçalho.
  // "loopback" confia nesse cabeçalho só quando a conexão vem da própria máquina (o túnel).
  confiarEmProxy: env.TRUST_PROXY || "loopback",
  fusoHorario: env.FUSO_HORARIO || "America/Sao_Paulo",

  banco: env.BANCO || path.join(RAIZ, "dados", "cronograma.sqlite"),
  pastaArquivos: env.PASTA_ARQUIVOS || path.join(RAIZ, "dados", "arquivos_enviados"),
  pastaEmails: env.PASTA_EMAILS || path.join(RAIZ, "dados", "emails_enviados"),
  tamanhoMaximoArquivoMB: 20,

  email: {
    real: emailReal,
    host: env.EMAIL_HOST || "",
    porta: Number(env.EMAIL_PORT || 587),
    usuario: emailUsuario,
    senha: emailSenha,
    tls: bool(env.EMAIL_USE_TLS, true),
    // O Gmail só aceita enviar com o próprio endereço como remetente.
    remetente: env.DEFAULT_FROM_EMAIL || (emailReal ? `Cronograma de Entregas <${emailUsuario}>` : "Cronograma <nao-responda@escola.local>"),
  },
  // Endereços com estes finais são fictícios (dados de exemplo) e nunca recebem e-mail.
  dominiosFicticios: [".test", ".example", ".invalid", ".localhost", ".local"],

  // Quantas horas antes do prazo sai o aviso "prazo chegando".
  lembreteAntecedenciaHoras: Number(env.LEMBRETE_ANTECEDENCIA_HORAS || 48),
  // De quantos em quantos minutos o servidor verifica os lembretes.
  lembreteIntervaloMinutos: Number(env.LEMBRETE_INTERVALO_MINUTOS || 15),

  pontosNoPrazo: 10,
  pontosAtrasado: 3,
  // false = ranking conta só os prazos criados pela coordenação.
  rankingContaPrazosDoProfessor: bool(env.RANKING_CONTA_PRAZOS_DO_PROFESSOR, true),
};
