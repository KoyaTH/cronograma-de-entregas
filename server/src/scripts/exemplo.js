// Cria contas e prazos de exemplo para testar o sistema:  npm run exemplo
//
// Todas as contas de exemplo usam a senha SENHA_EXEMPLO abaixo.
// São só para teste local: troque ou desative antes de usar com dados reais.
import { gerarHash } from "../auth.js";
import { db, transacao } from "../db.js";

export const SENHA_EXEMPLO = "Cronograma@2026";

const ADMIN = { nome: "Coordenação", sobrenome: "", email: "coordenacao@escola.test" };
const PROFESSORES = [
  ["Ana", "Ribeiro", "ana.ribeiro@escola.test"],
  ["Bruno", "Carvalho", "bruno.carvalho@escola.test"],
  ["Carla", "Mendes", "carla.mendes@escola.test"],
  ["Diego", "Souza", "diego.souza@escola.test"],
  ["Eduarda", "Lima", "eduarda.lima@escola.test"],
];

// [documento, dias a partir de hoje, [hora, minuto], situação de cada professor]
// "ok" = entregue no prazo, "tarde" = com atraso, "deve" = não entregou, "-" = prazo futuro
const PRAZOS = [
  ["Plano de ensino anual", -40, [18, 0], ["ok", "ok", "tarde", "ok", "ok"]],
  ["Plano de aula — 3º bimestre", -21, [23, 59], ["ok", "tarde", "ok", "deve", "ok"]],
  ["Notas do 3º bimestre", -7, [12, 0], ["ok", "ok", "deve", "deve", "tarde"]],
  ["Relatório de alunos com dificuldade", -1, [17, 30], ["ok", "deve", "deve", "ok", "ok"]],
  ["Projeto da feira de ciências", 1, [10, 0], ["ok", "-", "-", "-", "-"]],
  ["Plano de aula — 4º bimestre", 9, [23, 59], ["-", "-", "-", "-", "-"]],
  ["Notas do 4º bimestre", 26, [18, 0], ["-", "-", "-", "-", "-"]],
];

const HORA = 3600 * 1000;

function obterUsuario({ nome, sobrenome, email }, admin = false) {
  const existente = db.prepare("SELECT id FROM usuarios WHERE email = ?").get(email);
  if (existente) return existente.id;
  const hash = gerarHash(SENHA_EXEMPLO);
  return Number(db.prepare("INSERT INTO usuarios (nome, sobrenome, email, senha_hash, admin) VALUES (?, ?, ?, ?, ?)")
    .run(nome, sobrenome, email, hash, admin ? 1 : 0).lastInsertRowid);
}

export function popularExemplo() {
  const adminId = obterUsuario(ADMIN, true);
  const professores = PROFESSORES.map(([nome, sobrenome, email]) => obterUsuario({ nome, sobrenome, email }));

  if (db.prepare("SELECT COUNT(*) AS n FROM prazos").get().n > 0) {
    return { criados: 0, mensagem: "Já existem prazos cadastrados; não criei prazos de exemplo." };
  }

  const inserir = db.prepare("INSERT INTO prazos (professor_id, titulo, descricao, data_limite, criado_por, entregue_em, nome_arquivo) VALUES (?, ?, ?, ?, ?, ?, ?)");
  let total = 0;
  transacao(() => {
    for (const [titulo, dias, [hora, minuto], situacoes] of PRAZOS) {
      const limite = new Date();
      limite.setDate(limite.getDate() + dias);
      limite.setHours(hora, minuto, 0, 0);
      professores.forEach((profId, i) => {
        const s = situacoes[i];
        const entregue = s === "ok" ? new Date(limite - 20 * HORA) : s === "tarde" ? new Date(limite.getTime() + 30 * HORA) : null;
        inserir.run(profId, titulo, dias < 0 ? "Use o modelo da coordenação." : "", limite.toISOString(), adminId,
          entregue?.toISOString() ?? null, "");
        total++;
      });
    }
    // Um prazo que a própria professora agendou para si.
    const proprio = new Date();
    proprio.setDate(proprio.getDate() + 3);
    proprio.setHours(20, 0, 0, 0);
    inserir.run(professores[0], "Revisar provas de recuperação", "", proprio.toISOString(), professores[0], null, "");
    total++;
  });
  return { criados: total, mensagem: `Pronto: 1 administrador, ${professores.length} professores e ${total} prazos de exemplo.` };
}

// Roda só quando chamado direto (npm run exemplo), não quando importado pelos testes.
if (process.argv[1]?.endsWith("exemplo.js")) {
  // A senha das contas de exemplo está escrita aqui no código: nunca criar essas contas num banco em uso.
  const reais = db.prepare("SELECT COUNT(*) AS n FROM usuarios WHERE email NOT LIKE '%@escola.test'").get().n;
  if (reais > 0 && !process.argv.includes("--forcar")) {
    console.error(`Este banco já tem ${reais} conta(s) de verdade. Não criei as contas de exemplo, porque a senha delas é pública.`);
    console.error("Use os dados de exemplo só num banco vazio, para testar.");
    process.exit(1);
  }
  console.log(popularExemplo().mensagem);
  console.log("Atenção: remova as contas de exemplo antes de usar com professores de verdade (npm run remover-exemplo).");
}
