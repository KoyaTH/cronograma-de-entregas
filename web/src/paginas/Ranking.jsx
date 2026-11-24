import { Link, useSearchParams } from "react-router";
import { Cabecalho, Carregando } from "../componentes.jsx";
import { useApi, useSessao } from "../sessao.jsx";

export default function Ranking() {
  const { usuario } = useSessao();
  const [busca] = useSearchParams();
  const estado = useApi(`/ranking?ordem=${busca.get("ordem") || "pontos"}`);

  return (
    <Carregando estado={estado}>
      {({ ordem, ordens, linhas, regras }) => (
        <>
          <Cabecalho titulo="Ranking de entregas" sub="Quem mais entrega, e quem entrega no horário.">
            <nav className="abas" aria-label="Ordenar ranking por">
              {ordens.map((o) => <Link key={o.chave} to={`?ordem=${o.chave}`} className={o.chave === ordem ? "ativo" : ""}>{o.rotulo}</Link>)}
            </nav>
          </Cabecalho>

          <section className="caixa">
            <div className="rolagem">
              <table>
                <thead>
                  <tr>
                    <th>#</th><th>Professor</th><th className="num">Pontos</th><th className="num">Entregas</th>
                    <th className="num">No prazo</th><th className="num">Com atraso</th><th className="num">Devendo</th><th>% no prazo</th>
                  </tr>
                </thead>
                <tbody>
                  {linhas.map((l) => {
                    const eu = l.professor.id === usuario.id;
                    return (
                      <tr key={l.professor.id} className={eu ? "eu" : ""}>
                        <td><span className={`posicao${l.posicao <= 3 && l.entregas ? ` pos-${l.posicao}` : ""}`}>{l.posicao}</span></td>
                        <td><Link to={`/cronograma?professor=${l.professor.id}`}>{l.professor.nome}</Link>{eu && <> <span className="etiqueta">você</span></>}</td>
                        <td className={`num${ordem === "pontos" ? " destaque" : ""}`}>{l.pontos}</td>
                        <td className={`num${ordem === "entregas" ? " destaque" : ""}`}>{l.entregas}</td>
                        <td className="num">{l.noPrazo}</td>
                        <td className="num">{l.atrasadosEntregues}</td>
                        <td className="num">{l.vencidosPendentes ? <Link to="/pendencias" style={{ color: "var(--erro)" }}>{l.vencidosPendentes}</Link> : 0}</td>
                        <td className={ordem === "percentual" ? "destaque" : ""}>
                          {l.percentualNoPrazo === null ? <span className="legenda">sem prazos vencidos</span> : (
                            <div className="celula-pct">
                              <span className="tabular">{l.percentualNoPrazo}%</span>
                              <div className="barra"><span style={{ width: `${l.percentualNoPrazo}%` }} /></div>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {!linhas.length && <tr><td colSpan={8} className="vazio">Nenhum professor cadastrado.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>

          <p className="legenda">
            Pontos: +{regras.pontosNoPrazo} por entrega no prazo, +{regras.pontosAtrasado} por entrega com atraso.
            “% no prazo” considera tudo que já venceu ou já foi entregue; entregas que ainda faltam contam contra.
            {!regras.contaPrazosDoProfessor && " Só contam os prazos criados pela coordenação."}
          </p>
        </>
      )}
    </Carregando>
  );
}
