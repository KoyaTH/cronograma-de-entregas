import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { api } from "../api.js";
import { Cabecalho, Campo, useIrCom } from "../componentes.jsx";
import { useApi, useSessao } from "../sessao.jsx";
import { campoParaIso, paraCampoDataHora } from "../util.js";

export default function PrazoFormulario() {
  const { id } = useParams();
  const novo = !id;
  const { usuario } = useSessao();
  const admin = usuario.admin;
  const [busca] = useSearchParams();
  const navegar = useNavigate();
  const irCom = useIrCom();

  const { dados: lista } = useApi("/professores-ativos");
  const professores = lista?.professores || [];

  const [form, setForm] = useState({
    titulo: "", descricao: "", dataLimite: "",
    professores: busca.get("professor") ? [Number(busca.get("professor"))] : [],
    professor: "",
  });
  const [erros, setErros] = useState({});
  const [erroGeral, setErroGeral] = useState("");
  const [enviando, setEnviando] = useState(false);

  // Edição: carrega o prazo atual.
  useEffect(() => {
    if (novo) return;
    api.get(`/prazos/${id}`).then(({ prazo }) => {
      if (!prazo.podeEditar) {
        irCom(`/prazos/${id}`, "Só a coordenação pode alterar este prazo.", "error");
        return;
      }
      setForm((f) => ({ ...f, titulo: prazo.titulo, descricao: prazo.descricao, dataLimite: paraCampoDataHora(prazo.dataLimite), professor: String(prazo.professor.id) }));
    }, (e) => setErroGeral(e.message));
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const mudar = (campo) => (e) => setForm({ ...form, [campo]: e.target.value });
  const marcarProfessor = (pid) => setForm((f) => ({
    ...f, professores: f.professores.includes(pid) ? f.professores.filter((x) => x !== pid) : [...f.professores, pid],
  }));
  const todosMarcados = professores.length > 0 && professores.every((p) => form.professores.includes(p.id));

  async function salvar(evento) {
    evento.preventDefault();
    setEnviando(true);
    setErros({});
    setErroGeral("");
    const corpo = { titulo: form.titulo, descricao: form.descricao, dataLimite: campoParaIso(form.dataLimite) };
    try {
      if (novo) {
        if (admin) corpo.professores = form.professores;
        const r = await api.post("/prazos", corpo);
        if (admin) {
          let texto = `Prazo criado para ${r.ids.length} professor(es).`;
          if (r.avisados) texto += ` ${r.avisados} aviso(s) enviado(s) por e-mail.`;
          if (r.falhaEmail) texto += " O e-mail de aviso não saiu: confira a configuração no .env.";
          irCom("/cronograma", texto, r.falhaEmail ? "warning" : "success");
        } else {
          irCom(`/prazos/${r.ids[0]}`, "Prazo agendado. Você será avisado quando estiver chegando.");
        }
      } else {
        if (admin) corpo.professor = Number(form.professor);
        await api.put(`/prazos/${id}`, corpo);
        irCom(`/prazos/${id}`, "Prazo atualizado.");
      }
    } catch (e) {
      if (e.erros) setErros(e.erros);
      else setErroGeral(e.message);
      setEnviando(false);
    }
  }

  const sub = novo
    ? admin
      ? "Escolha um ou mais professores. Cada um recebe um e-mail avisando do novo prazo."
      : "Marque uma data para você mesmo entregar um documento. Você recebe um aviso quando estiver perto."
    : form.titulo;

  return (
    <>
      <Cabecalho titulo={novo ? (admin ? "Novo prazo" : "Agendar entrega") : "Editar prazo"} sub={sub} />
      <section className="caixa">
        <form className="formulario" onSubmit={salvar} noValidate>
          {erroGeral && <p className="erros-gerais" role="alert">{erroGeral}</p>}

          {admin && novo && (
            <fieldset className="campo">
              <legend>Professores</legend>
              <label className="marcar-todos">
                <input type="checkbox" id="marcar-todos" checked={todosMarcados}
                  onChange={() => setForm({ ...form, professores: todosMarcados ? [] : professores.map((p) => p.id) })} /> Marcar todos
              </label>
              <div className="opcoes">
                {professores.map((p) => (
                  <label key={p.id} htmlFor={`prof-${p.id}`}>
                    <input type="checkbox" id={`prof-${p.id}`} checked={form.professores.includes(p.id)} onChange={() => marcarProfessor(p.id)} /> {p.nome}
                  </label>
                ))}
                {!professores.length && <span className="legenda">Nenhum professor cadastrado ainda.</span>}
              </div>
              {erros.professores && <span className="erro" role="alert">{erros.professores}</span>}
            </fieldset>
          )}

          {admin && !novo && (
            <Campo id="professor" rotulo="Professor" erro={erros.professor}>
              <select id="professor" value={form.professor} onChange={mudar("professor")}>
                {professores.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </select>
            </Campo>
          )}

          <Campo id="titulo" rotulo="Documento" erro={erros.titulo}>
            <input id="titulo" type="text" maxLength={150} placeholder="Ex.: Plano de aula do 1º bimestre" value={form.titulo} onChange={mudar("titulo")} />
          </Campo>
          <Campo id="descricao" rotulo="Instruções" erro={erros.descricao}>
            <textarea id="descricao" rows={3} placeholder="Formato, modelo a seguir, observações…" value={form.descricao} onChange={mudar("descricao")} />
          </Campo>
          <Campo id="dataLimite" rotulo="Prazo (data e horário exato)" erro={erros.dataLimite}>
            <input id="dataLimite" type="datetime-local" value={form.dataLimite} onChange={mudar("dataLimite")} />
          </Campo>

          <div className="acoes">
            <button className="botao principal" type="submit" disabled={enviando}>{novo ? "Salvar prazo" : "Salvar alterações"}</button>
            <button className="botao" type="button" onClick={() => (novo ? navegar(-1) : navegar(`/prazos/${id}`))}>Cancelar</button>
            {novo && !admin && <Link className="legenda" to="/cronograma?meus=1">Ver meu cronograma</Link>}
          </div>
        </form>
      </section>
    </>
  );
}
