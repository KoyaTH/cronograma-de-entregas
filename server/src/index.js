import fs from "node:fs";
import path from "node:path";
import { criarApp } from "./app.js";
import { config, RAIZ } from "./config.js";
import { enviarLembretes } from "./email.js";

const app = criarApp();

app.listen(config.porta, () => {
  const telasProntas = fs.existsSync(path.join(RAIZ, "web", "dist"));
  console.log(`Cronograma rodando em http://localhost:${config.porta}`);
  if (!telasProntas) console.log("(Só a API. Para as telas, use \"npm run dev\" ou rode \"npm run build\" antes.)");
  console.log(config.email.real ? `E-mails: enviando de verdade por ${config.email.host}.` : `E-mails: modo teste, salvos em ${config.pastaEmails}`);
});

// Lembretes por e-mail: verifica logo após iniciar e depois a cada N minutos.
async function rodarLembretes() {
  try {
    const { proximo, atrasado } = await enviarLembretes();
    if (proximo || atrasado) console.log(`Lembretes enviados: ${proximo} de prazo chegando, ${atrasado} de prazo vencido.`);
  } catch (erro) {
    console.error("Falha ao enviar lembretes; tento de novo na próxima rodada:", erro.message);
  }
}
setTimeout(rodarLembretes, 10_000);
setInterval(rodarLembretes, config.lembreteIntervaloMinutos * 60_000);
