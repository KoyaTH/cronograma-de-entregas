import { Link } from "react-router";
import { Cabecalho, Carregando } from "../componentes.jsx";
import { useApi } from "../sessao.jsx";

export default function Professores() {
  const estado = useApi("/professores");
  return (
    <>
      <Cabecalho titulo="Professores" sub="Contas que podem entrar no sistema e receber prazos.">
        <Link className="botao principal" to="/professores/novo">Cadastrar professor</Link>
      </Cabecalho>
      <Carregando estado={estado}>
        {({ professores }) => (
          <section className="caixa">
            <div className="rolagem">
              <table>
                <thead>
                  <tr><th>Nome</th><th>E-mail</th><th className="num">Em aberto</th><th className="num">Atrasados</th><th className="num">Entregues</th><th /></tr>
                </thead>
                <tbody>
                  {professores.map((p) => (
                    <tr key={p.id} className={p.ativo ? "" : "inativo"}>
                      <td><Link to={`/cronograma?professor=${p.id}`}>{p.nome}</Link>{!p.ativo && <> <span className="etiqueta">desativado</span></>}</td>
                      <td>{p.email}</td>
                      <td className="num">{p.abertos}</td>
                      <td className="num">{p.atrasados ? <strong style={{ color: "var(--erro)" }}>{p.atrasados}</strong> : 0}</td>
                      <td className="num">{p.entregues}</td>
                      <td className="num">
                        <span className="acoes" style={{ justifyContent: "flex-end" }}>
                          {p.ativo && <Link className="botao pequeno" to={`/prazos/novo?professor=${p.id}`}>Novo prazo</Link>}
                          <Link className="botao pequeno" to={`/professores/${p.id}`}>Editar</Link>
                        </span>
                      </td>
                    </tr>
                  ))}
                  {!professores.length && <tr><td colSpan={6} className="vazio">Nenhum professor ainda. Cadastre o primeiro.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </Carregando>
    </>
  );
}
