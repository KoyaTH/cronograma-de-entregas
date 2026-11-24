import { Cabecalho, Carregando, ListaPrazos } from "../componentes.jsx";
import { useApi, useSessao } from "../sessao.jsx";

export default function Avisos() {
  const { usuario } = useSessao();
  const estado = useApi("/avisos");
  return (
    <>
      <Cabecalho
        titulo="Avisos de prazo"
        sub={usuario.admin
          ? "Prazos de todos os professores que venceram ou vencem logo."
          : "Seus prazos que venceram ou vencem logo. Você também recebe esses avisos por e-mail."}
      />
      <Carregando estado={estado}>
        {({ atrasados, proximos }) => (
          <>
            <section className="caixa">
              <div className="caixa-titulo"><h2>Prazo vencido</h2></div>
              <ListaPrazos prazos={atrasados} semProfessor={!usuario.admin} vazio="Nada vencido." />
            </section>
            <section className="caixa">
              <div className="caixa-titulo"><h2>Prazo chegando</h2></div>
              <ListaPrazos prazos={proximos} semProfessor={!usuario.admin} vazio="Nenhum prazo vencendo nas próximas horas." />
            </section>
          </>
        )}
      </Carregando>
    </>
  );
}
