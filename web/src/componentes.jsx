import { createContext, useContext, useEffect, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router";
import { useSessao } from "./sessao.jsx";
import { formatarDiaHora, tempoRelativo } from "./util.js";

// ---- mensagens de sucesso/erro no topo da página ------------------------------

// Mensagem na mesma página: mostrar(). Mensagem depois de mudar de página:
// irCom(url, texto), que leva a mensagem junto na navegação. Some ao trocar de página.

const ContextoMensagens = createContext(null);

export function ProvedorMensagens({ children }) {
  const [mensagem, setMensagem] = useState(null);
  const local = useLocation();
  useEffect(() => setMensagem(null), [local.key]);
  const mostrar = (texto, tipo = "success") => setMensagem({ texto, tipo });
  return <ContextoMensagens.Provider value={{ mensagem, mostrar }}>{children}</ContextoMensagens.Provider>;
}

export const useMensagens = () => useContext(ContextoMensagens);

export function useIrCom() {
  const navegar = useNavigate();
  return (url, texto, tipo = "success") => navegar(url, { state: { mensagem: { texto, tipo } } });
}

function Mensagens() {
  const { mensagem } = useMensagens();
  const local = useLocation();
  const m = mensagem || local.state?.mensagem;
  if (!m) return null;
  return <ul className="mensagens" role="status"><li className={m.tipo}>{m.texto}</li></ul>;
}

// ---- estrutura da página ------------------------------------------------------

function Sino({ total, urgente }) {
  return (
    <Link className="sino" to="/avisos" title="Avisos de prazo" aria-label={`Avisos de prazo: ${total}`}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
      </svg>
      {total > 0 && <span className={`contador${urgente ? " urgente" : ""}`}>{total}</span>}
    </Link>
  );
}

export function Layout({ children }) {
  const { usuario, avisos, sair, recarregar } = useSessao();
  const local = useLocation();
  const ativo = ({ isActive }) => (isActive ? "ativo" : "");

  // Atualiza o número do sininho a cada troca de página.
  useEffect(() => { recarregar(); }, [local.key, recarregar]);

  return (
    <>
      <header className="topo">
        <div className="topo-interno">
          <Link className="marca" to="/"><span className="marca-icone" aria-hidden="true">✓</span>Cronograma</Link>
          <nav className="menu" aria-label="Principal">
            <NavLink to="/" end className={ativo}>Painel</NavLink>
            <NavLink to="/cronograma" className={ativo}>Cronograma</NavLink>
            <NavLink to="/pendencias" className={ativo}>Quem está devendo</NavLink>
            <NavLink to="/ranking" className={ativo}>Ranking</NavLink>
            {usuario.admin && <NavLink to="/professores" className={ativo}>Professores</NavLink>}
          </nav>
          <div className="conta">
            <Sino total={avisos.total} urgente={avisos.temAtrasados} />
            <div className="usuario">
              <div className="papel">{usuario.admin ? "Administrador" : "Professor"}</div>
              <strong>{usuario.nome}</strong>
            </div>
            <Link className="link-botao" to="/senha">Senha</Link>
            <button className="link-botao" type="button" onClick={sair}>Sair</button>
          </div>
        </div>
      </header>
      <main className="pagina">
        <Mensagens />
        {children}
      </main>
    </>
  );
}

export function Cabecalho({ titulo, sub, children }) {
  return (
    <div className="cabecalho">
      <div>
        <h1>{titulo}</h1>
        {sub && <p className="sub">{sub}</p>}
      </div>
      {children && <div className="acoes">{children}</div>}
    </div>
  );
}

export function Carregando({ estado, children }) {
  if (estado.erro) return <section className="caixa"><p className="erros-gerais">{estado.erro.message}</p></section>;
  if (!estado.dados) return <p className="legenda" aria-busy="true">Carregando…</p>;
  return children(estado.dados);
}

// ---- prazos ---------------------------------------------------------------------

export const Selo = ({ prazo }) => <span className={`selo selo-${prazo.status}`}>{prazo.statusRotulo}</span>;

export function PrazoItem({ prazo, semProfessor = false }) {
  const s = prazo.status;
  return (
    <li>
      <Link className="item" to={`/prazos/${prazo.id}`}>
        <span className={`faixa faixa-${s}`} aria-hidden="true" />
        <span>
          <span className="item-titulo">{prazo.titulo}</span>
          <span className="item-meta">
            {!semProfessor && <span>{prazo.professor.nome}</span>}
            <span className="tabular">{formatarDiaHora(prazo.dataLimite)}</span>
            {!prazo.criadoPeloAdmin && <span className="etiqueta">agendado pelo professor</span>}
          </span>
        </span>
        <span className="item-direita">
          <Selo prazo={prazo} />
          {!prazo.entregueEm && <span>{tempoRelativo(prazo.dataLimite)}</span>}
        </span>
      </Link>
    </li>
  );
}

export function ListaPrazos({ prazos, vazio, semProfessor }) {
  if (!prazos.length) return <p className="vazio">{vazio}</p>;
  return <ul className="lista">{prazos.map((p) => <PrazoItem key={p.id} prazo={p} semProfessor={semProfessor} />)}</ul>;
}

// ---- formulários -----------------------------------------------------------------

export function Campo({ id, rotulo, erro, ajuda, children }) {
  return (
    <div className="campo">
      <label htmlFor={id}>{rotulo}</label>
      {children}
      {ajuda && <span className="ajuda">{ajuda}</span>}
      {erro && <span className="erro" role="alert">{erro}</span>}
    </div>
  );
}
