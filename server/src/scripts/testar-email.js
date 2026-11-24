// Manda um e-mail de teste para conferir a configuração do .env:
//   npm run testar-email -- seu@email.com
import { config } from "../config.js";
import { enviarEmail } from "../email.js";

const destino = process.argv[2];
if (!destino) {
  console.error("Diga para onde mandar o teste:  npm run testar-email -- seu@email.com");
  process.exit(1);
}

if (!config.email.real) {
  const faltando = [["EMAIL_HOST", config.email.host], ["EMAIL_HOST_USER", config.email.usuario], ["EMAIL_HOST_PASSWORD", config.email.senha]]
    .filter(([, valor]) => !valor).map(([nome]) => nome);
  console.error(`O envio real está desligado porque falta preencher no .env: ${faltando.join(", ")}.`);
  console.error(`Enquanto isso, os e-mails vão para a pasta ${config.pastaEmails}`);
  process.exit(1);
}

console.log(`Conectando em ${config.email.host}:${config.email.porta} como ${config.email.usuario}…`);
try {
  await enviarEmail({
    para: destino,
    assunto: "Teste do Cronograma de Entregas",
    texto: "Se você recebeu esta mensagem, os avisos de prazo por e-mail estão funcionando.",
  });
  console.log(`E-mail de teste enviado para ${destino}. Confira a caixa de entrada (e o spam).`);
  process.exit(0);
} catch (erro) {
  console.error(`Não consegui enviar: ${erro.message}`);
  if (erro.responseCode === 535 || /Username and Password not accepted/i.test(erro.message)) {
    console.error("O Gmail recusou o login. Use uma senha de app (16 letras), não a senha normal da conta.");
    console.error("Ela é criada em https://myaccount.google.com/apppasswords e exige a verificação em duas etapas ligada.");
  }
  process.exit(1);
}
