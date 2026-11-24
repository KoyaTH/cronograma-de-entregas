import { Link } from "react-router";
import { Cabecalho, Carregando, ListaPrazos, Selo } from "../componentes.jsx";
import { useApi, useSessao } from "../sessao.jsx";
import { formatarDataCurta, plural } from "../util.js";

function Indicador({ valor, rotulo, para, alerta }) {
  const conteudo = <><span className="valor">{valor}</span><span className="rotulo">{rotulo}</span></>;
  const classe = `indicador${alerta ? " alerta" : ""}`;
  return para ? <Link className={classe} to={para}>{conteudo}</Link> : <div className={classe}>{conteudo}</div>;
}

function PainelAdmin({ dados }) {
  const t = dados.totais;
  return (
    <>
      <Cabecalho titulo="Painel da coordenação" sub={`Situação das entregas hoje, ${new Date().toLocaleDateString("pt-BR")}.`}>
        <Link className="botao" to="/professores/novo">Cadastrar professor</Link>
        <Link className="botao principal" to="/prazos/novo">Novo prazo</Link>
      </Cabecalho>

      <div className="resumo">
        <Indicador valor={t.atrasados} rotulo="entregas atrasadas" para="/pendencias" alerta={t.atrasados > 0} />
        <Indicador valor={t.abertos} rotulo="prazos em aberto" para="/cronograma" />
        <Indicador valor={t.entreguesMes} rotulo="entregas neste mês" />
        <Indicador valor={t.professores} rotulo="professores ativos" para="/professores" />
      </div>

      <div className="grade-2">
        <section className="caixa">
          <div className="caixa-titulo"><h2>Atrasados</h2><Link to="/pendencias">Ver por professor</Link></div>
          <ListaPrazos prazos={dados.atrasados.slice(0, 8)} vazio="Ninguém está devendo. Todas as entregas vencidas foram feitas." />
        </section>
        <section className="caixa">
          <div className="caixa-titulo"><h2>Próximos prazos</h2><Link to="/cronograma">Cronograma</Link></div>
          <ListaPrazos prazos={dados.proximos} vazio="Nenhum prazo em aberto. Crie um em “Novo prazo”." />
        </section>
      </div>

      <section className="caixa">
        <div className="caixa-titulo"><h2>Entregas recentes</h2></div>
        {dados.recentes.length ? (
          <div className="rolagem">
            <table>
              <thead><tr><th>Professor</th><th>Documento</th><th>Entregue em</th><th>Situação</th></tr></thead>
              <tbody>
                {dados.recentes.map((p) => (
                  <tr key={p.id}>
                    <td>{p.professor.nome}</td>
                    <td><Link to={`/prazos/${p.id}`}>{p.titulo}</Link></td>
                    <td className="tabular">{formatarDataCurta(p.entregueEm)}</td>
                    <td><Selo prazo={p} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="vazio">Nenhuma entrega ainda.</p>}
      </section>
    </>
  );
}

function PainelProfessor({ dados, usuario }) {
  const atrasados = dados.atrasados.length;
  const linha = dados.minhaLinha;
  const sub = atrasados
    ? `Você tem ${plural(atrasados, "entrega atrasada", "entregas atrasadas")}.`
    : dados.proximosAvisos ? "Tem prazo chegando nas próximas horas." : "Nada atrasado. Bom trabalho.";

  return (
    <>
      <Cabecalho titulo={`Olá, ${usuario.primeiroNome}`} sub={sub}>
        <Link className="botao" to="/cronograma?meus=1">Meu cronograma</Link>
        <Link className="botao principal" to="/prazos/novo">Agendar entrega</Link>
      </Cabecalho>

      <div className="resumo">
        <Indicador valor={atrasados} rotulo="atrasadas" para="/avisos" alerta={atrasados > 0} />
        <Indicador valor={dados.proximosAvisos} rotulo="vencem logo" para="/avisos" />
        {linha && <Indicador valor={`${linha.posicao}º`} rotulo={`no ranking, de ${dados.totalNoRanking}`} para="/ranking" />}
        {linha && <Indicador valor={linha.pontos} rotulo={`pontos · ${plural(linha.entregas, "entrega")}`} para="/ranking" />}
      </div>

      <div className="grade-2">
        <section className="caixa">
          <div className="caixa-titulo"><h2>Para entregar</h2><Link to="/cronograma?meus=1">Ver no calendário</Link></div>
          <ListaPrazos semProfessor prazos={[...dados.atrasados, ...dados.proximos]} vazio="Nenhuma entrega pendente. Use “Agendar entrega” para marcar um prazo para você." />
        </section>
        <section className="caixa">
          <div className="caixa-titulo"><h2>Suas últimas entregas</h2></div>
          <ListaPrazos semProfessor prazos={dados.recentes} vazio="Quando você enviar um arquivo, ele aparece aqui." />
        </section>
      </div>
    </>
  );
}

export default function Painel() {
  const { usuario } = useSessao();
  const estado = useApi("/painel");
  return (
    <Carregando estado={estado}>
      {(dados) => (usuario.admin ? <PainelAdmin dados={dados} /> : <PainelProfessor dados={dados} usuario={usuario} />)}
    </Carregando>
  );
}
