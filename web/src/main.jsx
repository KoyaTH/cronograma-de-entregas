import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router";
import { Layout, ProvedorMensagens } from "./componentes.jsx";
import { ProvedorSessao, useSessao } from "./sessao.jsx";
import "./estilo.css";

import Avisos from "./paginas/Avisos.jsx";
import Cronograma from "./paginas/Cronograma.jsx";
import Entrar from "./paginas/Entrar.jsx";
import Painel from "./paginas/Painel.jsx";
import Pendencias from "./paginas/Pendencias.jsx";
import PrazoDetalhe from "./paginas/PrazoDetalhe.jsx";
import PrazoFormulario from "./paginas/PrazoFormulario.jsx";
import ProfessorFormulario from "./paginas/ProfessorFormulario.jsx";
import Professores from "./paginas/Professores.jsx";
import Ranking from "./paginas/Ranking.jsx";
import Senha from "./paginas/Senha.jsx";

function SemPermissao() {
  return (
    <section className="caixa" style={{ maxWidth: 520 }}>
      <h1>Você não tem acesso a esta página</h1>
      <p>Esta área é só para a coordenação. Se precisar de algo aqui, fale com o administrador.</p>
    </section>
  );
}

function AreaLogada() {
  const { carregando, usuario, saiu } = useSessao();
  const local = useLocation();
  if (carregando) return null;
  if (!usuario) {
    // Quem clicou em "Sair" vai para o login limpo; quem caiu aqui sem login volta para onde estava depois de entrar.
    const destino = saiu || local.pathname === "/" ? "/entrar" : `/entrar?proximo=${encodeURIComponent(local.pathname + local.search)}`;
    return <Navigate to={destino} replace />;
  }

  const soAdmin = (elemento) => (usuario.admin ? elemento : <SemPermissao />);
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Painel />} />
        <Route path="/cronograma" element={<Cronograma />} />
        <Route path="/pendencias" element={<Pendencias />} />
        <Route path="/ranking" element={<Ranking />} />
        <Route path="/avisos" element={<Avisos />} />
        <Route path="/senha" element={<Senha />} />
        <Route path="/prazos/novo" element={<PrazoFormulario />} />
        <Route path="/prazos/:id" element={<PrazoDetalhe />} />
        <Route path="/prazos/:id/editar" element={<PrazoFormulario />} />
        <Route path="/professores" element={soAdmin(<Professores />)} />
        <Route path="/professores/novo" element={soAdmin(<ProfessorFormulario />)} />
        <Route path="/professores/:id" element={soAdmin(<ProfessorFormulario />)} />
        <Route path="*" element={<section className="caixa"><h1>Página não encontrada</h1></section>} />
      </Routes>
    </Layout>
  );
}

createRoot(document.getElementById("raiz")).render(
  <StrictMode>
    <BrowserRouter>
      <ProvedorSessao>
        <ProvedorMensagens>
          <Routes>
            <Route path="/entrar" element={<Entrar />} />
            <Route path="/*" element={<AreaLogada />} />
          </Routes>
        </ProvedorMensagens>
      </ProvedorSessao>
    </BrowserRouter>
  </StrictMode>,
);
