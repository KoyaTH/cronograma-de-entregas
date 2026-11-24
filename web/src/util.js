// Formatação de datas em português.

const diaHora = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const dataCurta = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const dataCompleta = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const horaMinuto = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });

/** "qui., 12/11 · 12:00" */
export function formatarDiaHora(iso) {
  const partes = diaHora.formatToParts(new Date(iso));
  const valor = (tipo) => partes.find((p) => p.type === tipo)?.value ?? "";
  const semana = valor("weekday").replace(".", "");
  return `${semana.charAt(0).toUpperCase()}${semana.slice(1)}, ${valor("day")}/${valor("month")} · ${valor("hour")}:${valor("minute")}`;
}

export const formatarDataCurta = (iso) => dataCurta.format(new Date(iso)).replace(",", "");
export const formatarHora = (iso) => horaMinuto.format(new Date(iso));

/** "quinta-feira, 12 de novembro de 2026 · 12:00" */
export function formatarDataCompleta(iso) {
  const d = new Date(iso);
  return `${dataCompleta.format(d)} · ${horaMinuto.format(d)}`;
}

const relativo = new Intl.RelativeTimeFormat("pt-BR", { numeric: "always" });
const UNIDADES = [["year", 365 * 86400], ["month", 30 * 86400], ["week", 7 * 86400], ["day", 86400], ["hour", 3600], ["minute", 60]];

/** "em 21 horas", "há 3 dias" */
export function tempoRelativo(iso, agora = new Date()) {
  const segundos = (new Date(iso) - agora) / 1000;
  const abs = Math.abs(segundos);
  for (const [unidade, tamanho] of UNIDADES) {
    if (abs >= tamanho || unidade === "minute") {
      return relativo.format(Math.round(segundos / tamanho), unidade);
    }
  }
  return "";
}

/** Converte ISO para o valor do <input type="datetime-local"> no fuso do navegador. */
export function paraCampoDataHora(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** O valor do datetime-local é horário local; o servidor guarda em UTC. */
export const campoParaIso = (valor) => (valor ? new Date(valor).toISOString() : "");

export const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

/** "820 KB", "3,4 MB" */
export function formatarTamanho(bytes) {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
}

export const plural =(n, singular, pluralTexto = `${singular}s`) => `${n} ${n === 1 ? singular : pluralTexto}`;
