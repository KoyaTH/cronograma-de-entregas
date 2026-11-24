// Banco de dados SQLite (embutido no Node, sem instalar nada).
// Datas ficam em texto ISO (UTC), ex.: 2026-11-20T13:00:00.000Z
import fs from "node:fs";
import path from "node:path";
import { config } from "./config.js";

let DatabaseSync;
try {
  ({ DatabaseSync } = await import("node:sqlite"));
} catch {
  console.error("Este projeto precisa do Node.js 22.13 ou mais novo (tem SQLite embutido). Instale a versão LTS em https://nodejs.org");
  process.exit(1);
}

if (config.banco !== ":memory:") fs.mkdirSync(path.dirname(config.banco), { recursive: true });

export const db = new DatabaseSync(config.banco);
db.exec("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;");

db.exec(`
  CREATE TABLE IF NOT EXISTS usuarios (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    nome        TEXT NOT NULL,
    sobrenome   TEXT NOT NULL DEFAULT '',
    email       TEXT NOT NULL UNIQUE COLLATE NOCASE,
    senha_hash  TEXT NOT NULL,
    admin       INTEGER NOT NULL DEFAULT 0,
    ativo       INTEGER NOT NULL DEFAULT 1,
    criado_em   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );

  CREATE TABLE IF NOT EXISTS prazos (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    professor_id  INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    titulo        TEXT NOT NULL,
    descricao     TEXT NOT NULL DEFAULT '',
    data_limite   TEXT NOT NULL,
    criado_por    INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
    criado_em     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    atualizado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    arquivo       TEXT NOT NULL DEFAULT '',
    nome_arquivo  TEXT NOT NULL DEFAULT '',
    entregue_em   TEXT,
    observacao    TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX IF NOT EXISTS prazos_data ON prazos(data_limite);
  CREATE INDEX IF NOT EXISTS prazos_professor ON prazos(professor_id);

  -- Arquivos de uma entrega (um prazo pode ter vários).
  CREATE TABLE IF NOT EXISTS arquivos (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    prazo_id    INTEGER NOT NULL REFERENCES prazos(id) ON DELETE CASCADE,
    caminho     TEXT NOT NULL,
    nome        TEXT NOT NULL,
    tamanho     INTEGER NOT NULL DEFAULT 0,
    enviado_em  TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS arquivos_prazo ON arquivos(prazo_id);

  -- Com quais outros professores os arquivos de um prazo foram compartilhados.
  -- Sem nada aqui, só o próprio professor e a coordenação abrem os arquivos.
  CREATE TABLE IF NOT EXISTS compartilhamentos (
    prazo_id      INTEGER NOT NULL REFERENCES prazos(id) ON DELETE CASCADE,
    professor_id  INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    PRIMARY KEY (prazo_id, professor_id)
  );

  -- Avisos por e-mail já enviados (cada tipo sai uma vez por prazo).
  CREATE TABLE IF NOT EXISTS lembretes (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    prazo_id    INTEGER NOT NULL REFERENCES prazos(id) ON DELETE CASCADE,
    tipo        TEXT NOT NULL CHECK (tipo IN ('novo', 'proximo', 'atrasado')),
    enviado_em  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (prazo_id, tipo)
  );
`);

// Versões antigas guardavam um único arquivo na própria tabela de prazos.
// Move esses arquivos para a tabela nova (roda uma vez; depois não acha mais nada).
db.exec(`
  BEGIN;
  INSERT INTO arquivos (prazo_id, caminho, nome, enviado_em)
    SELECT id, arquivo, CASE WHEN nome_arquivo <> '' THEN nome_arquivo ELSE 'arquivo' END, COALESCE(entregue_em, atualizado_em)
      FROM prazos WHERE arquivo <> '';
  UPDATE prazos SET arquivo = '', nome_arquivo = '' WHERE arquivo <> '';
  COMMIT;
`);

export function transacao(fn) {
  db.exec("BEGIN");
  try {
    const resultado = fn();
    db.exec("COMMIT");
    return resultado;
  } catch (erro) {
    db.exec("ROLLBACK");
    throw erro;
  }
}

export const agoraIso = () => new Date().toISOString();
