import { Link, useSearchParams } from "react-router";
import { Cabecalho, ListaPrazos } from "../componentes.jsx";
import { useApi, useSessao } from "../sessao.jsx";
import { formatarHora, MESES, plural } from "../util.js";

const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const chaveDia = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const textoMes = (ano, mes) => `${ano}-${String(mes + 1).padStart(2, "0")}`;

/** Semanas do mês (domingo a sábado), incluindo os dias de borda dos meses vizinhos. */
function semanasDoMes(ano, mes) {
  const inicio = new Date(ano, mes, 1);
  inicio.setDate(1 - inicio.getDay());
  const semanas = [];
  const dia = new Date(inicio);
  do {
    const semana = [];
    for (let i = 0; i < 7; i++) {
      semana.push(new Date(dia));
      dia.setDate(dia.getDate() + 1);
    }
    semanas.push(semana);
  } while (dia.getMonth() === mes);
  return semanas;
}

export default function Cronograma() {
  const { usuario } = useSessao();
  const [busca, setBusca] = useSearchParams();
  const hoje = new Date();

  const [anoTexto, mesTexto] = (busca.get("mes") || "").split("-");
  const valido = Number(anoTexto) > 1999 && Number(mesTexto) >= 1 && Number(mesTexto) <= 12;
  const ano = valido ? Number(anoTexto) : hoje.getFullYear();
  const mes = valido ? Number(mesTexto) - 1 : hoje.getMonth();
  const professorId = busca.get("meus") === "1" && !usuario.admin ? String(usuario.id) : busca.get("professor") || "";

  const { dados } = useApi(`/prazos?mes=${textoMes(ano, mes)}${professorId ? `&professor=${professorId}` : ""}`);
  const { dados: listaProfessores } = useApi("/professores-ativos");
  const professores = listaProfessores?.professores || [];
  const professorFiltro = professores.find((p) => String(p.id) === professorId);

  // O servidor manda uma janela folgada; aqui fica só o que cai neste mês, no fuso do navegador.
  const prazos = (dados?.prazos || []).filter((p) => {
    const d = new Date(p.dataLimite);
    return d.getFullYear() === ano && d.getMonth() === mes;
  });
  const porDia = new Map();
  for (const p of prazos) {
    const chave = chaveDia(new Date(p.dataLimite));
    porDia.set(chave, [...(porDia.get(chave) || []), p]);
  }

  const irPara = (novoAno, novoMes) => {
    const d = new Date(novoAno, novoMes, 1);
    const params = { mes: textoMes(d.getFullYear(), d.getMonth()) };
    if (professorId) params.professor = professorId;
    setBusca(params);
  };
  const filtrar = (id) => setBusca(id ? { mes: textoMes(ano, mes), professor: id } : { mes: textoMes(ano, mes) });

  const titulo = `${MESES[mes]} de ${ano}`;
  return (
    <>
      <Cabecalho titulo="Cronograma" sub={professorFiltro ? `Prazos de ${professorFiltro.nome}` : "Prazos de todos os professores"}>
        <Link className="botao principal" to={`/prazos/novo${professorId && usuario.admin ? `?professor=${professorId}` : ""}`}>
          {usuario.admin ? "Novo prazo" : "Agendar entrega"}
        </Link>
      </Cabecalho>

      <div className="cal-topo">
        <div className="cal-nav">
          <button className="botao pequeno" type="button" onClick={() => irPara(ano, mes - 1)} aria-label="Mês anterior">←</button>
          <h2>{titulo}</h2>
          <button className="botao pequeno" type="button" onClick={() => irPara(ano, mes + 1)} aria-label="Próximo mês">→</button>
        </div>
        <div className="filtros">
          <label htmlFor="filtro-professor" className="legenda">Professor</label>
          <select id="filtro-professor" value={professorId} onChange={(e) => filtrar(e.target.value)}>
            <option value="">Todos</option>
            {professores.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
        </div>
      </div>

      <div className="calendario" role="grid" aria-label={titulo}>
        {DIAS.map((d) => <div key={d} className="cal-cab" role="columnheader">{d}</div>)}
        {semanasDoMes(ano, mes).flat().map((dia) => {
          const doMes = dia.getMonth() === mes;
          const ehHoje = chaveDia(dia) === chaveDia(hoje);
          return (
            <div key={dia.toISOString()} className={`cal-dia${doMes ? "" : " fora"}${ehHoje ? " hoje" : ""}`} role="gridcell">
              <span className="cal-num">{dia.getDate()}</span>
              {doMes && (porDia.get(chaveDia(dia)) || []).map((p) => (
                <Link key={p.id} className={`cal-evento ${p.status}`} to={`/prazos/${p.id}`} title={`${p.titulo} — ${p.professor.nome} — ${formatarHora(p.dataLimite)} — ${p.statusRotulo}`}>
                  <b>{formatarHora(p.dataLimite)}</b> {!professorFiltro && `${p.professor.primeiroNome}: `}{p.titulo}
                </Link>
              ))}
            </div>
          );
        })}
      </div>

      <section className="caixa">
        <div className="caixa-titulo"><h2>Todos os prazos de {titulo}</h2><span className="legenda">{plural(prazos.length, "prazo")}</span></div>
        {dados ? <ListaPrazos prazos={prazos} vazio="Nenhum prazo neste mês." /> : <p className="legenda">Carregando…</p>}
      </section>
    </>
  );
}
