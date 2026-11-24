// Apaga as contas de exemplo (e-mails @escola.test), os prazos e os arquivos delas:
//   npm run remover-exemplo
// Antes de apagar, salva uma cópia do banco em dados/backups/.
import fs from "node:fs";
import path from "node:path";
import { config } from "../config.js";
import { db } from "../db.js";

const exemplos = db.prepare("SELECT id, nome, email FROM usuarios WHERE email LIKE '%@escola.test'").all();
if (!exemplos.length) {
  console.log("Não há contas de exemplo no banco. Nada a fazer.");
  process.exit(0);
}

// Backup consistente do banco (funciona com o servidor ligado).
const pastaBackup = path.join(path.dirname(config.banco), "backups");
fs.mkdirSync(pastaBackup, { recursive: true });
const backup = path.join(pastaBackup, `antes-de-remover-exemplos-${new Date().toISOString().replace(/[:.]/g, "-")}.sqlite`);
db.exec(`VACUUM INTO '${backup.replace(/'/g, "''")}'`);

const ids = exemplos.map((u) => u.id);
const marcadores = ids.map(() => "?").join(",");
const arquivos = db.prepare(`SELECT a.caminho FROM arquivos a JOIN prazos p ON p.id = a.prazo_id WHERE p.professor_id IN (${marcadores})`).all(...ids);
const { n: prazos } = db.prepare(`SELECT COUNT(*) AS n FROM prazos WHERE professor_id IN (${marcadores})`).get(...ids);

db.exec("BEGIN");
db.prepare(`DELETE FROM usuarios WHERE id IN (${marcadores})`).run(...ids); // prazos, arquivos e avisos saem junto
db.exec("COMMIT");
for (const a of arquivos) fs.rmSync(path.join(config.pastaArquivos, a.caminho), { force: true });

console.log(`Removidas ${exemplos.length} contas de exemplo, ${prazos} prazos e ${arquivos.length} arquivos.`);
console.log(`Backup do banco antes da remoção: ${backup}`);
