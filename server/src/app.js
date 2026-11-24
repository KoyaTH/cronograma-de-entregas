import fs from "node:fs";
import path from "node:path";
import cookieParser from "cookie-parser";
import express from "express";
import { exigirCabecalhoApi, lerSessao } from "./auth.js";
import { config, RAIZ } from "./config.js";
import { cabecalhosDeSeguranca } from "./seguranca.js";
import { rotasConsultas } from "./rotas/consultas.js";
import { rotasPrazos } from "./rotas/prazos.js";
import { rotasProfessores } from "./rotas/professores.js";
import { rotasSessao } from "./rotas/sessao.js";

export function criarApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", config.confiarEmProxy);
  app.use(cabecalhosDeSeguranca);
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());
  app.use(lerSessao);

  const api = express.Router();
  api.use(exigirCabecalhoApi);
  api.use(rotasSessao);
  api.use(rotasConsultas);
  api.use("/prazos", rotasPrazos);
  api.use("/professores", rotasProfessores);
  api.use((_req, res) => res.status(404).json({ erro: "Endereço da API não existe." }));
  app.use("/api", api);

  // Em produção, o próprio servidor entrega as telas React já compiladas (npm run build).
  const telas = path.join(RAIZ, "web", "dist");
  if (fs.existsSync(telas)) {
    app.use(express.static(telas, { index: false }));
    app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(telas, "index.html")));
  }

  app.use((erro, _req, res, _next) => {
    console.error(erro);
    res.status(500).json({ erro: "Algo deu errado no servidor. Tente de novo; se continuar, avise a coordenação." });
  });
  return app;
}
