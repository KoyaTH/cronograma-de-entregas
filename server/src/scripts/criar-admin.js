// Cria uma conta de coordenação (administrador):  npm run criar-admin
// Pergunta nome, e-mail e senha no terminal.
import readline from "node:readline/promises";
import { gerarHash, problemaNaSenha } from "../auth.js";
import { db } from "../db.js";

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

const nome = (await rl.question("Nome: ")).trim();
const email = (await rl.question("E-mail: ")).trim().toLowerCase();
const senha = await rl.question("Senha (mínimo 8 caracteres): ");
rl.close();

const problema = !nome ? "Informe o nome." : !email.includes("@") ? "E-mail inválido." : problemaNaSenha(senha, email);
if (problema) {
  console.error(problema);
  process.exit(1);
}

const existente = db.prepare("SELECT id FROM usuarios WHERE email = ?").get(email);
if (existente) {
  db.prepare("UPDATE usuarios SET nome = ?, senha_hash = ?, admin = 1, ativo = 1 WHERE id = ?").run(nome, gerarHash(senha), existente.id);
  console.log(`A conta ${email} agora é administradora (senha atualizada).`);
} else {
  db.prepare("INSERT INTO usuarios (nome, email, senha_hash, admin) VALUES (?, ?, ?, 1)").run(nome, email, gerarHash(senha));
  console.log(`Administrador ${email} criado. Já pode entrar no sistema.`);
}
