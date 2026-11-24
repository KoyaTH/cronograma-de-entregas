// Cabeçalhos de segurança: instruções que o servidor manda junto com cada resposta
// e que o navegador obedece. Não mudam nada na aparência do site.
import { config } from "./config.js";

const POLITICA_DE_CONTEUDO = [
  // Por padrão, a página só carrega coisas do próprio site.
  "default-src 'self'",
  // Scripts: só os do próprio site. Um script injetado (ex.: num nome de arquivo) não roda.
  "script-src 'self'",
  // Estilos: os do site e as fontes do Google Fonts.
  "style-src 'self' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com",
  // Imagens: do site e o ícone embutido (data:).
  "img-src 'self' data:",
  // A página só conversa com a própria API.
  "connect-src 'self'",
  // Nada de plugins (Flash, Java…).
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  // Ninguém pode colocar o site dentro de outro (golpe de "clique escondido").
  "frame-ancestors 'none'",
].join("; ");

export function cabecalhosDeSeguranca(_req, res, next) {
  res.set({
    "Content-Security-Policy": POLITICA_DE_CONTEUDO,
    // Não deixa o navegador "adivinhar" o tipo de um arquivo (um .pdf não vira página).
    "X-Content-Type-Options": "nosniff",
    // Mesmo bloqueio de iframe do frame-ancestors, para navegadores antigos.
    "X-Frame-Options": "DENY",
    // Links para fora não levam o endereço da página atual (que pode ter o id do prazo).
    "Referrer-Policy": "same-origin",
    // O site não usa câmera, microfone, localização nem pagamento: deixa tudo desligado.
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
    // Isola a janela do site de janelas abertas por outros sites.
    "Cross-Origin-Opener-Policy": "same-origin",
    // Outros sites não podem embutir os arquivos daqui.
    "Cross-Origin-Resource-Policy": "same-origin",
  });
  // Com HTTPS: o navegador passa a usar sempre HTTPS neste endereço (por 180 dias).
  if (config.siteUrl.startsWith("https://")) {
    res.set("Strict-Transport-Security", "max-age=15552000");
  }
  next();
}
