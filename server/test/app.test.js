// Testes automáticos:  npm test
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, beforeEach, describe, test } from "node:test";

// Banco em memória e pastas temporárias: os testes nunca mexem nos dados reais.
const pastaTemp = fs.mkdtempSync(path.join(os.tmpdir(), "cronograma-teste-"));
process.env.BANCO = ":memory:";
process.env.PASTA_ARQUIVOS = path.join(pastaTemp, "arquivos");
process.env.PASTA_EMAILS = path.join(pastaTemp, "emails");
process.env.EMAIL_HOST_USER = "";
process.env.EMAIL_HOST_PASSWORD = "";
process.env.LEMBRETE_ANTECEDENCIA_HORAS = "48";
process.env.SECRET_KEY = "chave-so-para-os-testes-automaticos-0123456789"; // nunca grava no .env real

const { config, garantirChaveSecreta } = await import("../src/config.js");
const { limparLimites, LIMITE_POR_EMAIL } = await import("../src/limite-login.js");
const { db } = await import("../src/db.js");
const { gerarHash } = await import("../src/auth.js");
const { criarApp } = await import("../src/app.js");
const { enviarLembretes, usarCaixaDeTeste } = await import("../src/email.js");
const { calcularRanking, statusDoPrazo } = await import("../src/regras.js");

config.dominiosFicticios = [".invalid"]; // nos testes, @escola.test recebe e-mail (na caixa de teste)

const SENHA = "SenhaTeste#2026";
const HORA = 3600 * 1000;
let servidor;
let base;
let caixa;
let ids;

before(async () => {
  servidor = criarApp().listen(0);
  await new Promise((ok) => servidor.once("listening", ok));
  base = `http://127.0.0.1:${servidor.address().port}`;
});
after(() => {
  servidor.close();
  fs.rmSync(pastaTemp, { recursive: true, force: true });
});

beforeEach(() => {
  db.exec("DELETE FROM lembretes; DELETE FROM compartilhamentos; DELETE FROM arquivos; DELETE FROM prazos; DELETE FROM usuarios;");
  limparLimites();
  caixa = usarCaixaDeTeste();
  config.rankingContaPrazosDoProfessor = true;
  const hash = gerarHash(SENHA);
  const criar = (nome, email, admin = 0) => Number(db.prepare("INSERT INTO usuarios (nome, email, senha_hash, admin) VALUES (?, ?, ?, ?)").run(nome, email, hash, admin).lastInsertRowid);
  ids = {
    admin: criar("Coordenação", "admin@escola.test", 1),
    ana: criar("Ana", "ana@escola.test"),
    bruno: criar("Bruno", "bruno@escola.test"),
  };
});

/** Cria um prazo `horas` a partir de agora; entregueHoras é relativo ao prazo. */
function prazo(professorId, horas, { criadoPor = ids.admin, entregueHoras = null } = {}) {
  const limite = new Date(Date.now() + horas * HORA);
  const entregue = entregueHoras === null ? null : new Date(limite.getTime() + entregueHoras * HORA).toISOString();
  return Number(db.prepare("INSERT INTO prazos (professor_id, titulo, data_limite, criado_por, entregue_em) VALUES (?, 'Doc', ?, ?, ?)")
    .run(professorId, limite.toISOString(), criadoPor, entregue).lastInsertRowid);
}

/** Cliente HTTP que guarda o cookie de sessão. */
async function entrar(email) {
  let cookie = "";
  const chamar = async (metodo, url, corpo) => {
    const headers = { "X-Requested-With": "cronograma", Cookie: cookie };
    let body;
    if (corpo instanceof FormData) body = corpo;
    else if (corpo !== undefined) { headers["Content-Type"] = "application/json"; body = JSON.stringify(corpo); }
    const r = await fetch(base + url, { method: metodo, headers, body });
    const setCookie = r.headers.get("set-cookie");
    if (setCookie) cookie = setCookie.split(";")[0];
    const tipo = r.headers.get("content-type") || "";
    return { status: r.status, dados: tipo.includes("json") ? await r.json() : await r.arrayBuffer() };
  };
  const r = await chamar("POST", "/api/entrar", { email, senha: SENHA });
  assert.equal(r.status, 200, `login de ${email}`);
  return {
    get: (url) => chamar("GET", url),
    post: (url, corpo) => chamar("POST", url, corpo ?? {}),
    put: (url, corpo) => chamar("PUT", url, corpo),
    delete: (url) => chamar("DELETE", url),
  };
}

const prazoDoBanco = (id) => db.prepare("SELECT * FROM prazos WHERE id = ?").get(id);
/** Formulário com um ou mais arquivos; o conteúdo de cada um é "conteúdo de <nome>". */
const arquivos = (...nomes) => {
  const f = new FormData();
  for (const nome of nomes.length ? nomes : ["plano.pdf"]) f.append("arquivos", new Blob([`conteúdo de ${nome}`]), nome);
  return f;
};
const arquivoPdf = arquivos;
const arquivosNoBanco = (prazoId) => db.prepare("SELECT * FROM arquivos WHERE prazo_id = ? ORDER BY id").all(prazoId);
const existeNoDisco = (a) => fs.existsSync(path.join(config.pastaArquivos, a.caminho));

describe("situação do prazo", () => {
  test("cada status", () => {
    const status = (h, opcoes) => statusDoPrazo(prazoDoBanco(prazo(ids.ana, h, opcoes)));
    assert.equal(status(100), "pendente");
    assert.equal(status(10), "proximo");
    assert.equal(status(-1), "atrasado");
    assert.equal(status(-5, { entregueHoras: -1 }), "entregue_no_prazo");
    assert.equal(status(-5, { entregueHoras: 2 }), "entregue_atrasado");
  });

  test("horário exato: 1 minuto depois já é atraso", () => {
    assert.equal(statusDoPrazo(prazoDoBanco(prazo(ids.ana, -10, { entregueHoras: 1 / 60 }))), "entregue_atrasado");
  });
});

describe("permissões", () => {
  test("professor não edita prazo da coordenação", async () => {
    const id = prazo(ids.ana, 50);
    const ana = await entrar("ana@escola.test");
    const r = await ana.put(`/api/prazos/${id}`, { titulo: "Mudei", dataLimite: "2099-01-01T13:00:00.000Z" });
    assert.equal(r.status, 403);
    assert.equal(prazoDoBanco(id).titulo, "Doc");
  });

  test("professor edita o prazo que ele mesmo criou", async () => {
    const id = prazo(ids.ana, 50, { criadoPor: ids.ana });
    const ana = await entrar("ana@escola.test");
    const r = await ana.put(`/api/prazos/${id}`, { titulo: "Mudei", descricao: "", dataLimite: "2099-01-01T13:00:00.000Z" });
    assert.equal(r.status, 200);
    assert.equal(prazoDoBanco(id).titulo, "Mudei");
  });

  test("professor não entrega pelo colega", async () => {
    const id = prazo(ids.bruno, 50);
    const ana = await entrar("ana@escola.test");
    assert.equal((await ana.post(`/api/prazos/${id}/entrega`, arquivoPdf())).status, 403);
  });

  test("professor não acessa o cadastro de professores", async () => {
    const ana = await entrar("ana@escola.test");
    assert.equal((await ana.get("/api/professores")).status, 403);
  });

  test("login aceita e-mail com maiúsculas", async () => {
    await entrar("ANA@escola.test");
  });

  test("senha errada não entra", async () => {
    const r = await fetch(`${base}/api/entrar`, {
      method: "POST", headers: { "Content-Type": "application/json", "X-Requested-With": "cronograma" },
      body: JSON.stringify({ email: "ana@escola.test", senha: "errada123" }),
    });
    assert.equal(r.status, 400);
  });

  test("sem o cabeçalho da API a requisição é recusada (proteção CSRF)", async () => {
    const r = await fetch(`${base}/api/entrar`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "ana@escola.test", senha: SENHA }),
    });
    assert.equal(r.status, 403);
  });

  test("sem login, a API responde 401", async () => {
    assert.equal((await fetch(`${base}/api/painel`)).status, 401);
  });
});

describe("fluxos", () => {
  test("admin cria o mesmo prazo para vários professores e eles são avisados", async () => {
    const admin = await entrar("admin@escola.test");
    const r = await admin.post("/api/prazos", { professores: [ids.ana, ids.bruno], titulo: "Plano de aula", descricao: "", dataLimite: "2099-03-10T21:00:00.000Z" });
    assert.equal(r.status, 201);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM prazos WHERE titulo = 'Plano de aula'").get().n, 2);
    assert.equal(caixa.length, 2);
    assert.match(caixa[0].subject, /Novo prazo: Plano de aula/);
  });

  test("prazo no passado é recusado", async () => {
    const ana = await entrar("ana@escola.test");
    const r = await ana.post("/api/prazos", { titulo: "X", dataLimite: new Date(Date.now() - HORA).toISOString() });
    assert.equal(r.status, 400);
    assert.ok(r.dados.erros.dataLimite);
  });

  test("vários arquivos de uma vez, cada um baixa separado", async () => {
    const id = prazo(ids.ana, 50);
    const ana = await entrar("ana@escola.test");
    const r = await ana.post(`/api/prazos/${id}/entrega`, arquivos("Plano de aula 1º bimestre.pdf", "Notas.xlsx", "Foto do quadro.jpg"));
    assert.equal(r.status, 200);
    assert.equal(r.dados.enviados, 3);
    assert.equal(r.dados.noPrazo, true);
    assert.deepEqual(r.dados.prazo.arquivos.map((a) => a.nome), ["Plano de aula 1º bimestre.pdf", "Notas.xlsx", "Foto do quadro.jpg"]);
    assert.ok(arquivosNoBanco(id).every(existeNoDisco));

    const admin = await entrar("admin@escola.test");
    for (const a of r.dados.prazo.arquivos) {
      const download = await admin.get(`/api/prazos/${id}/arquivos/${a.id}`);
      assert.equal(download.status, 200);
      assert.equal(Buffer.from(download.dados).toString(), `conteúdo de ${a.nome}`);
    }
  });

  test("adicionar arquivo depois do prazo deixa a entrega atrasada", async () => {
    const id = prazo(ids.ana, 50);
    const ana = await entrar("ana@escola.test");
    await ana.post(`/api/prazos/${id}/entrega`, arquivos("parte 1.pdf"));
    assert.equal(statusDoPrazo(prazoDoBanco(id)), "entregue_no_prazo");

    // Simula: o primeiro arquivo foi 2h atrás, o prazo venceu 1h atrás, e agora ela manda mais um.
    db.prepare("UPDATE prazos SET data_limite = ? WHERE id = ?").run(new Date(Date.now() - HORA).toISOString(), id);
    db.prepare("UPDATE arquivos SET enviado_em = ? WHERE prazo_id = ?").run(new Date(Date.now() - 2 * HORA).toISOString(), id);
    const r = await ana.post(`/api/prazos/${id}/entrega`, arquivos("parte 2.pdf"));
    assert.equal(r.dados.noPrazo, false);
    assert.equal(r.dados.prazo.status, "entregue_atrasado");
    assert.deepEqual(r.dados.prazo.arquivos.map((a) => a.noPrazo), [true, false]);

    // Tirando o arquivo atrasado, a entrega volta a contar como no prazo.
    const atrasado = r.dados.prazo.arquivos[1];
    const depois = await ana.delete(`/api/prazos/${id}/arquivos/${atrasado.id}`);
    assert.equal(depois.dados.prazo.status, "entregue_no_prazo");
  });

  test("remover o último arquivo volta o prazo para pendente e apaga do disco", async () => {
    const id = prazo(ids.ana, 50);
    const ana = await entrar("ana@escola.test");
    await ana.post(`/api/prazos/${id}/entrega`, arquivos("único.pdf"));
    const [arquivo] = arquivosNoBanco(id);
    const r = await ana.delete(`/api/prazos/${id}/arquivos/${arquivo.id}`);
    assert.equal(r.status, 200);
    assert.equal(prazoDoBanco(id).entregue_em, null);
    await new Promise((ok) => setTimeout(ok, 50));
    assert.equal(existeNoDisco(arquivo), false);
  });

  test("colega não remove arquivo de outro professor", async () => {
    const id = prazo(ids.ana, 50);
    const ana = await entrar("ana@escola.test");
    await ana.post(`/api/prazos/${id}/entrega`, arquivos("meu.pdf"));
    const bruno = await entrar("bruno@escola.test");
    const [arquivo] = arquivosNoBanco(id);
    assert.equal((await bruno.delete(`/api/prazos/${id}/arquivos/${arquivo.id}`)).status, 403);
    assert.equal(arquivosNoBanco(id).length, 1);
  });

  test("um arquivo proibido no meio cancela o envio inteiro", async () => {
    const id = prazo(ids.ana, 50);
    const ana = await entrar("ana@escola.test");
    const r = await ana.post(`/api/prazos/${id}/entrega`, arquivos("ok.pdf", "virus.exe"));
    assert.equal(r.status, 400);
    assert.match(r.dados.erro, /virus\.exe/);
    assert.equal(arquivosNoBanco(id).length, 0);
    assert.equal(prazoDoBanco(id).entregue_em, null);
  });

  test("limite de arquivos por envio", async () => {
    const id = prazo(ids.ana, 50);
    const ana = await entrar("ana@escola.test");
    const nomes = Array.from({ length: 11 }, (_, i) => `parte ${i + 1}.pdf`);
    const r = await ana.post(`/api/prazos/${id}/entrega`, arquivos(...nomes));
    assert.equal(r.status, 400);
    assert.equal(arquivosNoBanco(id).length, 0);
  });

  test("admin desfaz a entrega e todos os arquivos somem", async () => {
    const id = prazo(ids.ana, 50);
    const ana = await entrar("ana@escola.test");
    await ana.post(`/api/prazos/${id}/entrega`, arquivos("a.pdf", "b.pdf"));
    const salvos = arquivosNoBanco(id);
    const admin = await entrar("admin@escola.test");
    assert.equal((await admin.delete(`/api/prazos/${id}/entrega`)).status, 200);
    assert.equal(prazoDoBanco(id).entregue_em, null);
    assert.equal(arquivosNoBanco(id).length, 0);
    await new Promise((ok) => setTimeout(ok, 50));
    assert.ok(salvos.every((a) => !existeNoDisco(a)));
  });

  test("excluir o prazo apaga os arquivos dele", async () => {
    const id = prazo(ids.ana, 50);
    const ana = await entrar("ana@escola.test");
    await ana.post(`/api/prazos/${id}/entrega`, arquivos("a.pdf", "b.pdf"));
    const salvos = arquivosNoBanco(id);
    const admin = await entrar("admin@escola.test");
    assert.equal((await admin.delete(`/api/prazos/${id}`)).status, 200);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM arquivos").get().n, 0);
    await new Promise((ok) => setTimeout(ok, 50));
    assert.ok(salvos.every((a) => !existeNoDisco(a)));
  });

  test("todas as telas respondem para os dois perfis", async () => {
    const id = prazo(ids.ana, 5);
    for (const email of ["admin@escola.test", "ana@escola.test"]) {
      const c = await entrar(email);
      for (const url of ["/api/eu", "/api/painel", "/api/prazos", "/api/pendencias", "/api/ranking", "/api/avisos", "/api/professores-ativos", `/api/prazos/${id}`]) {
        assert.equal((await c.get(url)).status, 200, `${url} (${email})`);
      }
    }
  });

  test("admin cadastra professor e ele consegue entrar", async () => {
    const admin = await entrar("admin@escola.test");
    const r = await admin.post("/api/professores", { nome: "Carla", sobrenome: "Mendes", email: "carla@escola.test", senha: SENHA });
    assert.equal(r.status, 201);
    await entrar("carla@escola.test");
  });

  test("professor desativado não entra mais", async () => {
    const admin = await entrar("admin@escola.test");
    await admin.put(`/api/professores/${ids.bruno}`, { nome: "Bruno", email: "bruno@escola.test", ativo: false });
    const r = await fetch(`${base}/api/entrar`, {
      method: "POST", headers: { "Content-Type": "application/json", "X-Requested-With": "cronograma" },
      body: JSON.stringify({ email: "bruno@escola.test", senha: SENHA }),
    });
    assert.equal(r.status, 400);
  });
});

describe("lembretes por e-mail", () => {
  test("cada aviso sai uma vez só", async () => {
    prazo(ids.ana, 10); // chegando
    prazo(ids.bruno, -3); // vencido
    prazo(ids.ana, 200); // longe: sem aviso
    prazo(ids.ana, -3, { entregueHoras: -1 }); // entregue: sem aviso
    assert.deepEqual(await enviarLembretes(), { proximo: 1, atrasado: 1 });
    assert.deepEqual(await enviarLembretes(), { proximo: 0, atrasado: 0 });
    assert.equal(caixa.length, 2);
  });

  test("não envia para endereço fictício", async () => {
    const id = Number(db.prepare("INSERT INTO usuarios (nome, email, senha_hash) VALUES ('X', 'x@escola.invalid', 'h')").run().lastInsertRowid);
    prazo(id, -3);
    assert.deepEqual(await enviarLembretes(), { proximo: 0, atrasado: 0 });
    assert.equal(caixa.length, 0);
  });

  test("mudar a data libera o aviso de novo", async () => {
    const id = prazo(ids.ana, 10);
    await enviarLembretes();
    const admin = await entrar("admin@escola.test");
    await admin.put(`/api/prazos/${id}`, { titulo: "Doc", dataLimite: new Date(Date.now() + 20 * HORA).toISOString() });
    assert.deepEqual(await enviarLembretes(), { proximo: 1, atrasado: 0 });
  });
});

describe("ranking", () => {
  test("três critérios", () => {
    // Ana: 1 no prazo, 1 devendo -> 10 pts, 1 entrega, 50%
    prazo(ids.ana, -10, { entregueHoras: -1 });
    prazo(ids.ana, -10);
    // Bruno: 2 com atraso -> 6 pts, 2 entregas, 0%
    prazo(ids.bruno, -10, { entregueHoras: 3 });
    prazo(ids.bruno, -10, { entregueHoras: 3 });

    const porPontos = calcularRanking("pontos");
    assert.equal(porPontos[0].professor.id, ids.ana);
    assert.equal(porPontos[0].pontos, 10);
    assert.equal(porPontos[0].percentualNoPrazo, 50);

    assert.equal(calcularRanking("entregas")[0].professor.id, ids.bruno);

    const porPercentual = calcularRanking("percentual");
    assert.equal(porPercentual[0].professor.id, ids.ana);
    assert.equal(porPercentual[1].percentualNoPrazo, 0);
  });

  test("pode ignorar os prazos que o professor criou para si", () => {
    config.rankingContaPrazosDoProfessor = false;
    prazo(ids.ana, -10, { criadoPor: ids.ana, entregueHoras: -1 });
    assert.equal(calcularRanking().find((l) => l.professor.id === ids.ana).pontos, 0);
  });

  test("empate divide a posição", () => {
    prazo(ids.ana, -10, { entregueHoras: -1 });
    prazo(ids.bruno, -10, { entregueHoras: -1 });
    const [a, b] = calcularRanking();
    assert.equal(a.posicao, 1);
    assert.equal(b.posicao, 1);
  });
});

describe("segurança", () => {
  const tentarLogin = async (email, senha) => {
    const r = await fetch(`${base}/api/entrar`, {
      method: "POST", headers: { "Content-Type": "application/json", "X-Requested-With": "cronograma" },
      body: JSON.stringify({ email, senha }),
    });
    return { status: r.status, dados: await r.json() };
  };

  test("depois de 5 senhas erradas a conta bloqueia, mesmo com a senha certa", async () => {
    for (let i = 1; i < LIMITE_POR_EMAIL; i++) assert.equal((await tentarLogin("ana@escola.test", "errada")).status, 400);
    const quinta = await tentarLogin("ana@escola.test", "errada");
    assert.equal(quinta.status, 429);
    assert.match(quinta.dados.erro, /bloqueado por 15 min/);
    assert.equal((await tentarLogin("ana@escola.test", SENHA)).status, 429);
    // Outra conta continua entrando normalmente.
    assert.equal((await tentarLogin("bruno@escola.test", SENHA)).status, 200);
  });

  test("avisa quando faltam poucas tentativas", async () => {
    for (let i = 0; i < LIMITE_POR_EMAIL - 3; i++) await tentarLogin("ana@escola.test", "errada");
    const r = await tentarLogin("ana@escola.test", "errada");
    assert.match(r.dados.erro, /mais 2 tentativas/);
  });

  test("login certo zera o contador", async () => {
    for (let i = 0; i < LIMITE_POR_EMAIL - 1; i++) await tentarLogin("ana@escola.test", "errada");
    assert.equal((await tentarLogin("ana@escola.test", SENHA)).status, 200);
    assert.equal((await tentarLogin("ana@escola.test", "errada")).status, 400); // não bloqueou
  });

  test("e-mail inexistente também conta tentativa (robô testando contas)", async () => {
    for (let i = 0; i < LIMITE_POR_EMAIL; i++) await tentarLogin("ninguem@escola.test", "x");
    assert.equal((await tentarLogin("ninguem@escola.test", "x")).status, 429);
  });

  test("colega não abre os arquivos nem vê os nomes", async () => {
    const id = prazo(ids.ana, 50);
    const ana = await entrar("ana@escola.test");
    await ana.post(`/api/prazos/${id}/entrega`, arquivos("Notas 7A.xlsx"));
    const [arquivo] = arquivosNoBanco(id);

    const bruno = await entrar("bruno@escola.test");
    const detalhe = (await bruno.get(`/api/prazos/${id}`)).dados.prazo;
    assert.equal(detalhe.podeVerArquivos, false);
    assert.equal(detalhe.totalArquivos, 1);
    assert.deepEqual(detalhe.arquivos, []);
    assert.equal((await bruno.get(`/api/prazos/${id}/arquivos/${arquivo.id}`)).status, 403);

    const admin = await entrar("admin@escola.test");
    assert.equal((await admin.get(`/api/prazos/${id}/arquivos/${arquivo.id}`)).status, 200);
  });

  test("professor compartilha com um colega e depois tira", async () => {
    const id = prazo(ids.ana, 50);
    const ana = await entrar("ana@escola.test");
    await ana.post(`/api/prazos/${id}/entrega`, arquivos("plano.pdf"));
    const [arquivo] = arquivosNoBanco(id);
    const bruno = await entrar("bruno@escola.test");

    const r = await ana.put(`/api/prazos/${id}/compartilhamento`, { professores: [ids.bruno] });
    assert.equal(r.status, 200);
    assert.deepEqual(r.dados.prazo.compartilhadoCom.map((p) => p.nome), ["Bruno"]);
    assert.equal((await bruno.get(`/api/prazos/${id}/arquivos/${arquivo.id}`)).status, 200);
    assert.equal((await bruno.get(`/api/prazos/${id}`)).dados.prazo.arquivos.length, 1);

    await ana.put(`/api/prazos/${id}/compartilhamento`, { professores: [] });
    assert.equal((await bruno.get(`/api/prazos/${id}/arquivos/${arquivo.id}`)).status, 403);
  });

  test("só o dono ou a coordenação escolhem o compartilhamento", async () => {
    const id = prazo(ids.ana, 50);
    const bruno = await entrar("bruno@escola.test");
    assert.equal((await bruno.put(`/api/prazos/${id}/compartilhamento`, { professores: [ids.bruno] })).status, 403);
    const admin = await entrar("admin@escola.test");
    assert.equal((await admin.put(`/api/prazos/${id}/compartilhamento`, { professores: [ids.bruno] })).status, 200);
  });

  test("compartilhamento ignora coordenação, o próprio dono e ids inventados", async () => {
    const id = prazo(ids.ana, 50);
    const ana = await entrar("ana@escola.test");
    const r = await ana.put(`/api/prazos/${id}/compartilhamento`, { professores: [ids.admin, ids.ana, 99999, ids.bruno] });
    assert.deepEqual(r.dados.prazo.compartilhadoCom.map((p) => p.nome), ["Bruno"]);
  });

  test("respostas trazem os cabeçalhos de segurança", async () => {
    const r = await fetch(`${base}/api/eu`);
    assert.match(r.headers.get("content-security-policy"), /frame-ancestors 'none'/);
    assert.match(r.headers.get("content-security-policy"), /script-src 'self'/);
    assert.equal(r.headers.get("x-content-type-options"), "nosniff");
    assert.equal(r.headers.get("x-frame-options"), "DENY");
    assert.equal(r.headers.get("x-powered-by"), null);
  });

  test("sem chave no .env, cria uma aleatória e grava no arquivo", () => {
    const arquivo = path.join(pastaTemp, "env-teste");
    fs.writeFileSync(arquivo, "PORTA=3000\nSECRET_KEY=\nEMAIL_HOST=smtp.gmail.com\n");
    const ambiente = {};
    const { chave, criada } = garantirChaveSecreta(arquivo, ambiente);
    assert.equal(criada, true);
    assert.ok(chave.length >= 32);
    const conteudo = fs.readFileSync(arquivo, "utf8");
    assert.ok(conteudo.includes(`SECRET_KEY=${chave}`));
    assert.ok(conteudo.includes("EMAIL_HOST=smtp.gmail.com")); // não mexe no resto
    // Rodando de novo com a chave salva, não troca.
    assert.equal(garantirChaveSecreta(arquivo, { SECRET_KEY: chave }).criada, false);
    // Chave curta demais é trocada.
    assert.equal(garantirChaveSecreta(arquivo, { SECRET_KEY: "123" }).criada, true);
  });
});
