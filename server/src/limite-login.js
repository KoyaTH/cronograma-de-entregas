// Limite de tentativas de login (proteção contra robôs que testam muitas senhas).
//
// - Por e-mail: 5 senhas erradas em 15 minutos bloqueiam aquela conta por 15 minutos.
// - Por endereço IP: 20 senhas erradas em 15 minutos bloqueiam aquele IP (pega quem
//   testa a mesma senha em várias contas).
// Um login certo zera o contador daquele e-mail.
// Fica na memória: reiniciar o servidor libera todos os bloqueios.

export const LIMITE_POR_EMAIL = 5;
export const LIMITE_POR_IP = 20;
export const JANELA_MS = 15 * 60 * 1000;

const registros = new Map(); // chave -> { falhas, inicio, bloqueadoAte }

const chaves = (email, ip) => [`email:${String(email).trim().toLowerCase()}`, `ip:${ip}`];

function registro(chave, agora) {
  const r = registros.get(chave);
  if (!r || (agora - r.inicio > JANELA_MS && (!r.bloqueadoAte || r.bloqueadoAte <= agora))) return null;
  return r;
}

/** Minutos que faltam para liberar (0 = pode tentar). */
export function minutosBloqueado(email, ip, agora = Date.now()) {
  let ate = 0;
  for (const chave of chaves(email, ip)) {
    const r = registro(chave, agora);
    if (r?.bloqueadoAte > agora) ate = Math.max(ate, r.bloqueadoAte);
  }
  return ate ? Math.ceil((ate - agora) / 60000) : 0;
}

/** Registra uma senha errada. Retorna quantas tentativas ainda restam para o e-mail. */
export function registrarFalha(email, ip, agora = Date.now()) {
  const [chaveEmail, chaveIp] = chaves(email, ip);
  const limites = { [chaveEmail]: LIMITE_POR_EMAIL, [chaveIp]: LIMITE_POR_IP };
  for (const chave of [chaveEmail, chaveIp]) {
    const r = registro(chave, agora) || { falhas: 0, inicio: agora, bloqueadoAte: 0 };
    r.falhas++;
    if (r.falhas >= limites[chave]) r.bloqueadoAte = agora + JANELA_MS;
    registros.set(chave, r);
  }
  return Math.max(0, LIMITE_POR_EMAIL - registros.get(chaveEmail).falhas);
}

export function registrarSucesso(email) {
  registros.delete(chaves(email, "")[0]);
}

/** Usado pelos testes. */
export function limparLimites() {
  registros.clear();
}

// Faxina de tempos em tempos para a memória não crescer.
setInterval(() => {
  const agora = Date.now();
  for (const [chave] of registros) if (!registro(chave, agora)) registros.delete(chave);
}, JANELA_MS).unref();
