// Envia os lembretes uma vez e sai:  npm run lembretes
// (O servidor já faz isso sozinho a cada 15 minutos enquanto estiver ligado.)
import { enviarLembretes } from "../email.js";

const { proximo, atrasado } = await enviarLembretes();
console.log(`Avisos enviados: ${proximo} de prazo chegando, ${atrasado} de prazo vencido.`);
process.exit(0);
