// Conversa com o servidor Node. Toda chamada leva o cabeçalho que o servidor
// exige contra CSRF e manda o cookie de sessão junto.

export class ErroApi extends Error {
  constructor(status, corpo) {
    super(corpo?.erro || "Não foi possível falar com o servidor. Confira a conexão e tente de novo.");
    this.status = status;
    this.erros = corpo?.erros || null; // erros por campo do formulário
  }
}

async function chamar(metodo, url, corpo) {
  const opcoes = { method: metodo, credentials: "same-origin", headers: { "X-Requested-With": "cronograma" } };
  if (corpo instanceof FormData) {
    opcoes.body = corpo;
  } else if (corpo !== undefined) {
    opcoes.headers["Content-Type"] = "application/json";
    opcoes.body = JSON.stringify(corpo);
  }
  let resposta;
  try {
    resposta = await fetch(`/api${url}`, opcoes);
  } catch {
    throw new ErroApi(0, null);
  }
  const dados = await resposta.json().catch(() => null);
  if (resposta.status === 401 && url !== "/entrar") {
    window.dispatchEvent(new Event("sessao-expirada"));
  }
  if (!resposta.ok) throw new ErroApi(resposta.status, dados);
  return dados;
}

export const api = {
  get: (url) => chamar("GET", url),
  post: (url, corpo) => chamar("POST", url, corpo ?? {}),
  put: (url, corpo) => chamar("PUT", url, corpo),
  delete: (url) => chamar("DELETE", url),
};
