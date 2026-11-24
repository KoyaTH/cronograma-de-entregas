import { useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { api } from "../api.js";
import { Carregando, Selo, useIrCom, useMensagens } from "../componentes.jsx";
import { useApi, useSessao } from "../sessao.jsx";
import { formatarDataCompleta, formatarDataCurta, formatarTamanho, plural, tempoRelativo } from "../util.js";

const EXTENSOES = [".pdf", ".doc", ".docx", ".odt", ".xls", ".xlsx", ".ods", ".ppt", ".pptx", ".odp", ".txt", ".jpg", ".jpeg", ".png", ".zip"];
const MAX_POR_ENVIO = 10;
const MAX_MB = 20;
const extensao = (nome) => (nome.includes(".") ? nome.slice(nome.lastIndexOf(".")).toLowerCase() : "");

/** Escolha de vários arquivos (botão ou arrastar e soltar) e envio. */
function FormularioEntrega({ prazo, aoEnviar }) {
  const [escolhidos, setEscolhidos] = useState([]);
  const [observacao, setObservacao] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [arrastando, setArrastando] = useState(false);
  const campo = useRef(null);

  function adicionar(lista) {
    setErro("");
    const novos = [...lista];
    const recusado = novos.find((f) => !EXTENSOES.includes(extensao(f.name)));
    if (recusado) return setErro(`“${recusado.name}” não é um tipo aceito. Envie PDF, Word, Excel, PowerPoint, imagem, TXT ou ZIP.`);
    const grande = novos.find((f) => f.size > MAX_MB * 1024 * 1024);
    if (grande) return setErro(`“${grande.name}” passa de ${MAX_MB} MB. Compacte ou divida antes de enviar.`);

    setEscolhidos((atuais) => {
      const semRepetir = novos.filter((f) => !atuais.some((a) => a.name === f.name && a.size === f.size));
      const todos = [...atuais, ...semRepetir];
      if (todos.length > MAX_POR_ENVIO) {
        setErro(`Envie no máximo ${MAX_POR_ENVIO} arquivos de cada vez. Mande o restante num segundo envio.`);
        return todos.slice(0, MAX_POR_ENVIO);
      }
      return todos;
    });
  }

  async function enviar(evento) {
    evento.preventDefault();
    if (!escolhidos.length) return setErro("Escolha pelo menos um arquivo.");
    setEnviando(true);
    setErro("");
    const dados = new FormData();
    escolhidos.forEach((f) => dados.append("arquivos", f));
    dados.append("observacao", observacao);
    try {
      const r = await api.post(`/prazos/${prazo.id}/entrega`, dados);
      setEscolhidos([]);
      setObservacao("");
      if (campo.current) campo.current.value = "";
      aoEnviar(r);
    } catch (e) {
      setErro(e.message);
    }
    setEnviando(false);
  }

  const soltar = (e) => {
    e.preventDefault();
    setArrastando(false);
    adicionar(e.dataTransfer.files);
  };

  return (
    <form className="formulario" onSubmit={enviar}>
      <div
        className={`area-arquivos${arrastando ? " arrastando" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setArrastando(true); }}
        onDragLeave={() => setArrastando(false)}
        onDrop={soltar}
      >
        <label htmlFor="arquivos" className="botao">{prazo.arquivos.length ? "Adicionar arquivos" : "Escolher arquivos"}</label>
        <input id="arquivos" ref={campo} type="file" multiple className="escondido" accept={EXTENSOES.join(",")}
          onChange={(e) => { adicionar(e.target.files); e.target.value = ""; }} />
        <span className="legenda">ou arraste para cá. Pode escolher vários de uma vez (até {MAX_POR_ENVIO}, {MAX_MB} MB cada).</span>
      </div>

      {escolhidos.length > 0 && (
        <ul className="lista-arquivos">
          {escolhidos.map((f) => (
            <li key={f.name + f.size}>
              <span className="arquivo-nome">{f.name}</span>
              <span className="legenda tabular">{formatarTamanho(f.size)}</span>
              <button type="button" className="link-botao" onClick={() => setEscolhidos((l) => l.filter((x) => x !== f))} aria-label={`Tirar ${f.name} da lista`}>Tirar</button>
            </li>
          ))}
        </ul>
      )}

      <div className="campo">
        <label htmlFor="observacao">Observação (opcional)</label>
        <textarea id="observacao" rows={2} value={observacao} onChange={(e) => setObservacao(e.target.value)} />
      </div>
      {prazo.status !== "atrasado" && new Date(prazo.dataLimite) > new Date() && prazo.arquivos.length > 0 && (
        <p className="legenda">Arquivos enviados depois do prazo deixam a entrega toda como atrasada.</p>
      )}
      {erro && <p className="erros-gerais" role="alert">{erro}</p>}
      <div>
        <button className="botao principal" type="submit" disabled={enviando || !escolhidos.length}>
          {enviando ? "Enviando…" : escolhidos.length ? `Enviar ${plural(escolhidos.length, "arquivo")}` : "Enviar"}
        </button>
      </div>
    </form>
  );
}

/** Um arquivo já enviado, com baixar e remover (remover pede confirmação). */
function ArquivoEnviado({ prazo, arquivo, podeRemover, aoRemover }) {
  const [confirmando, setConfirmando] = useState(false);
  const ultimo = prazo.arquivos.length === 1;
  return (
    <li>
      <a className="arquivo-nome" href={`/api/prazos/${prazo.id}/arquivos/${arquivo.id}`}>{arquivo.nome}</a>
      <span className="legenda tabular">{[formatarTamanho(arquivo.tamanho), formatarDataCurta(arquivo.enviadoEm)].filter(Boolean).join(" · ")}</span>
      {!arquivo.noPrazo && <span className="selo selo-entregue_atrasado">após o prazo</span>}
      {podeRemover && (confirmando ? (
        <span className="confirmar">
          {ultimo && <span className="legenda">É o único arquivo: a entrega volta a ficar pendente.</span>}
          <button type="button" className="botao pequeno perigo" onClick={() => aoRemover(arquivo)}>Remover</button>
          <button type="button" className="botao pequeno" onClick={() => setConfirmando(false)}>Cancelar</button>
        </span>
      ) : (
        <button type="button" className="link-botao" onClick={() => setConfirmando(true)}>Remover</button>
      ))}
    </li>
  );
}

/** Quem pode abrir os arquivos: o professor do prazo escolhe colegas além da coordenação. */
function CaixaCompartilhar({ prazo, usuario, aoSalvar }) {
  const { dados } = useApi("/professores-ativos");
  const [editando, setEditando] = useState(false);
  const [marcados, setMarcados] = useState([]);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  const souDono = prazo.professor.id === usuario.id;
  const colegas = (dados?.professores || []).filter((p) => p.id !== prazo.professor.id);
  const nomes = prazo.compartilhadoCom.map((p) => p.nome);
  const base = souDono ? "Você e a coordenação" : `${prazo.professor.nome} e a coordenação`;

  const abrir = () => { setMarcados(prazo.compartilhadoCom.map((p) => p.id)); setErro(""); setEditando(true); };
  const alternar = (id) => setMarcados((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));

  async function salvar() {
    setSalvando(true);
    setErro("");
    try {
      await api.put(`/prazos/${prazo.id}/compartilhamento`, { professores: marcados });
      setEditando(false);
      aoSalvar(marcados.length);
    } catch (e) {
      setErro(e.message);
    }
    setSalvando(false);
  }

  return (
    <section className="caixa">
      <div className="caixa-titulo">
        <h2>Quem pode abrir os arquivos</h2>
        {!editando && <button type="button" className="botao pequeno" onClick={abrir}>Compartilhar com professores</button>}
      </div>
      <p>
        <span aria-hidden="true">🔒 </span>{base}
        {nomes.length ? <>, e também <strong>{nomes.join(", ")}</strong>.</> : ". Mais ninguém."}
      </p>
      {editando && (
        <>
          <p className="legenda">Marque os colegas que precisam ver os arquivos desta entrega. Vale para os arquivos já enviados e os próximos.</p>
          {colegas.length ? (
            <div className="opcoes">
              {colegas.map((p) => (
                <label key={p.id} htmlFor={`compartilhar-${p.id}`}>
                  <input type="checkbox" id={`compartilhar-${p.id}`} checked={marcados.includes(p.id)} onChange={() => alternar(p.id)} /> {p.nome}
                </label>
              ))}
            </div>
          ) : <p className="vazio">Não há outros professores cadastrados.</p>}
          {erro && <p className="erros-gerais" role="alert">{erro}</p>}
          <div className="acoes">
            <button type="button" className="botao principal" disabled={salvando} onClick={salvar}>Salvar</button>
            <button type="button" className="botao" onClick={() => setEditando(false)}>Cancelar</button>
          </div>
        </>
      )}
    </section>
  );
}

export default function PrazoDetalhe() {
  const { id } = useParams();
  const { usuario, recarregar: recarregarSessao } = useSessao();
  const estado = useApi(`/prazos/${id}`);
  const { mostrar } = useMensagens();
  const irCom = useIrCom();
  const [confirmarExclusao, setConfirmarExclusao] = useState(false);
  const [confirmarDesfazer, setConfirmarDesfazer] = useState(false);

  const depoisDeMudar = () => { estado.recarregar(); recarregarSessao(); };

  async function acao(fn, sucesso) {
    try {
      await fn();
      if (sucesso) mostrar(sucesso);
      depoisDeMudar();
    } catch (e) {
      mostrar(e.message, "error");
    }
  }

  async function excluir() {
    try {
      await api.delete(`/prazos/${id}`);
      irCom("/cronograma", "Prazo excluído.");
    } catch (e) {
      mostrar(e.message, "error");
    }
  }

  return (
    <Carregando estado={estado}>
      {({ prazo }) => {
        const podeRemover = prazo.podeEntregar || usuario.admin;
        return (
          <>
            <div className="cabecalho">
              <div>
                <p><Selo prazo={prazo} /></p>
                <h1 style={{ marginTop: 8 }}>{prazo.titulo}</h1>
                <p className="sub">{prazo.professor.nome}</p>
              </div>
              {prazo.podeEditar && (
                <div className="acoes">
                  <Link className="botao" to={`/prazos/${prazo.id}/editar`}>Editar</Link>
                  <button className="botao perigo" type="button" onClick={() => setConfirmarExclusao(true)}>Excluir</button>
                </div>
              )}
            </div>

            {confirmarExclusao && (
              <section className="caixa" role="alertdialog" aria-labelledby="titulo-excluir">
                <h2 id="titulo-excluir">Excluir este prazo?</h2>
                <p className="legenda">
                  O prazo some do cronograma e do ranking
                  {prazo.arquivos.length ? `, e ${plural(prazo.arquivos.length, "arquivo enviado é apagado", "arquivos enviados são apagados")}` : ""}. Não dá para desfazer.
                </p>
                <div className="acoes">
                  <button className="botao perigo" type="button" onClick={excluir}>Excluir prazo</button>
                  <button className="botao" type="button" onClick={() => setConfirmarExclusao(false)}>Cancelar</button>
                </div>
              </section>
            )}

            <div className="grade-2">
              <section className="caixa">
                <h2>Detalhes</h2>
                <dl className="dados">
                  <dt>Prazo</dt>
                  <dd className="tabular">{formatarDataCompleta(prazo.dataLimite)}</dd>
                  {!prazo.entregueEm && (
                    <>
                      <dt>Tempo</dt>
                      <dd><span className={`contagem ${prazo.status}`}>
                        {prazo.status === "atrasado" ? `Venceu ${tempoRelativo(prazo.dataLimite)}` : `Vence ${tempoRelativo(prazo.dataLimite)}`}
                      </span></dd>
                    </>
                  )}
                  <dt>Criado por</dt>
                  <dd>{prazo.criadoPeloAdmin ? `Coordenação${prazo.criadoPor && prazo.criadoPor !== "Coordenação" ? ` (${prazo.criadoPor})` : ""}` : "O próprio professor"}</dd>
                  {prazo.descricao && <><dt>Instruções</dt><dd style={{ whiteSpace: "pre-line" }}>{prazo.descricao}</dd></>}
                </dl>
                {!prazo.podeEditar && prazo.podeEntregar && prazo.criadoPeloAdmin && (
                  <p className="legenda">Este prazo foi definido pela coordenação. Só ela pode mudar a data.</p>
                )}
              </section>

              <section className="caixa">
                <div className="caixa-titulo">
                  <h2>Entrega</h2>
                  {prazo.totalArquivos > 0 && <span className="legenda">{plural(prazo.totalArquivos, "arquivo")}</span>}
                </div>

                {prazo.entregueEm && (
                  <dl className="dados">
                    <dt>Entregue em</dt><dd className="tabular">{formatarDataCurta(prazo.entregueEm)}</dd>
                    {prazo.observacao && <><dt>Observação</dt><dd style={{ whiteSpace: "pre-line" }}>{prazo.observacao}</dd></>}
                  </dl>
                )}

                {!prazo.podeVerArquivos && prazo.totalArquivos > 0 ? (
                  <p className="legenda">
                    <span aria-hidden="true">🔒 </span>
                    {plural(prazo.totalArquivos, "arquivo enviado", "arquivos enviados")}. Só quem enviou, a coordenação e as pessoas
                    com quem os arquivos foram compartilhados podem abrir.
                  </p>
                ) : prazo.arquivos.length > 0 ? (
                  <ul className="lista-arquivos">
                    {prazo.arquivos.map((a) => (
                      <ArquivoEnviado key={a.id} prazo={prazo} arquivo={a} podeRemover={podeRemover}
                        aoRemover={(arq) => acao(() => api.delete(`/prazos/${prazo.id}/arquivos/${arq.id}`), `“${arq.nome}” removido.`)} />
                    ))}
                  </ul>
                ) : prazo.entregueEm ? (
                  <p className="legenda">Entregue (dado de exemplo, sem arquivos).</p>
                ) : !prazo.podeEntregar && <p className="vazio">Ainda não entregue.</p>}

                {prazo.podeVerArquivos && !prazo.podeCompartilhar && prazo.totalArquivos > 0 && (
                  <p className="legenda">{prazo.professor.nome} compartilhou estes arquivos com você.</p>
                )}

                {usuario.admin && prazo.entregueEm && (confirmarDesfazer ? (
                  <div className="acoes">
                    <span className="legenda">Apagar {plural(prazo.arquivos.length, "arquivo")} e marcar como não entregue?</span>
                    <button className="botao pequeno perigo" type="button"
                      onClick={() => { setConfirmarDesfazer(false); acao(() => api.delete(`/prazos/${prazo.id}/entrega`), "Entrega desfeita. O professor precisa enviar de novo."); }}>
                      Desfazer entrega
                    </button>
                    <button className="botao pequeno" type="button" onClick={() => setConfirmarDesfazer(false)}>Cancelar</button>
                  </div>
                ) : (
                  <div><button className="link-botao" type="button" onClick={() => setConfirmarDesfazer(true)}>Desfazer entrega inteira (arquivos errados ou incompletos)</button></div>
                ))}

                {prazo.podeEntregar && (
                  <FormularioEntrega
                    prazo={prazo}
                    aoEnviar={(r) => {
                      const texto = `${plural(r.enviados, "arquivo enviado", "arquivos enviados")}.`;
                      mostrar(r.noPrazo ? `${texto} Entrega no prazo.` : `${texto} A entrega ficou registrada como fora do prazo.`, r.noPrazo ? "success" : "warning");
                      depoisDeMudar();
                    }}
                  />
                )}
              </section>
            </div>

            {prazo.podeCompartilhar && (
              <CaixaCompartilhar
                prazo={prazo}
                usuario={usuario}
                aoSalvar={(quantos) => {
                  mostrar(quantos ? `Arquivos compartilhados com ${plural(quantos, "professor", "professores")}.` : "Compartilhamento removido. Só você e a coordenação abrem os arquivos.");
                  depoisDeMudar();
                }}
              />
            )}
          </>
        );
      }}
    </Carregando>
  );
}
