import { Link } from "react-router";
import { Cabecalho, Carregando, ListaPrazos } from "../componentes.jsx";
import { useApi } from "../sessao.jsx";
import { plural } from "../util.js";

export default function Pendencias() {
  const estado = useApi("/pendencias");
  return (
    <Carregando estado={estado}>
      {({ totalAtrasados, grupos, proximos }) => (
        <>
          <Cabecalho
            titulo="Quem está devendo"
            sub={totalAtrasados
              ? `${plural(totalAtrasados, "entrega")} com prazo vencido, de ${plural(grupos.length, "professor", "professores")}.`
              : "Nenhuma entrega atrasada."}
          />
          {grupos.length ? (
            <div className="grupos">
              {grupos.map(({ professor, prazos }) => (
                <section className="caixa" key={professor.id}>
                  <div className="grupo-cab">
                    <h2><Link to={`/cronograma?professor=${professor.id}`}>{professor.nome}</Link></h2>
                    <span className="qtd">{plural(prazos.length, "atrasada")}</span>
                  </div>
                  <ListaPrazos semProfessor prazos={prazos} />
                </section>
              ))}
            </div>
          ) : <section className="caixa"><p className="vazio">Todo mundo em dia.</p></section>}

          <section className="caixa">
            <div className="caixa-titulo"><h2>Vencem nos próximos 7 dias</h2></div>
            <ListaPrazos prazos={proximos} vazio="Nenhum prazo nos próximos 7 dias." />
          </section>
        </>
      )}
    </Carregando>
  );
}
