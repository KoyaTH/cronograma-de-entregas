import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { api } from "../api.js";
import { Cabecalho, Campo, useIrCom } from "../componentes.jsx";

export default function ProfessorFormulario() {
  const { id } = useParams();
  const novo = !id;
  const irCom = useIrCom();
  const [form, setForm] = useState({ nome: "", sobrenome: "", email: "", senha: "", ativo: true });
  const [nomeAtual, setNomeAtual] = useState("");
  const [erros, setErros] = useState({});
  const [erroGeral, setErroGeral] = useState("");
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (novo) return;
    api.get(`/professores/${id}`).then(({ professor: p }) => {
      setForm({ nome: p.primeiroNome, sobrenome: p.sobrenome, email: p.email, senha: "", ativo: p.ativo });
      setNomeAtual(p.nome);
    }, (e) => setErroGeral(e.message));
  }, [id, novo]);

  const mudar = (campo) => (e) => setForm({ ...form, [campo]: e.target.type === "checkbox" ? e.target.checked : e.target.value });

  async function salvar(evento) {
    evento.preventDefault();
    setEnviando(true);
    setErros({});
    setErroGeral("");
    try {
      if (novo) {
        const { professor } = await api.post("/professores", form);
        irCom("/professores", `${professor.nome} cadastrado. Já pode entrar com o e-mail e a senha inicial.`);
      } else {
        await api.put(`/professores/${id}`, form);
        irCom("/professores", "Dados do professor atualizados.");
      }
    } catch (e) {
      if (e.erros) setErros(e.erros);
      else setErroGeral(e.message);
      setEnviando(false);
    }
  }

  return (
    <>
      <Cabecalho
        titulo={novo ? "Cadastrar professor" : nomeAtual || "Editar professor"}
        sub={novo ? "O professor entra com o e-mail e a senha inicial que você definir aqui." : "Desative a conta para tirar o professor do sistema sem apagar o histórico."}
      />
      <section className="caixa">
        <form className="formulario" onSubmit={salvar} autoComplete="off" noValidate>
          {erroGeral && <p className="erros-gerais" role="alert">{erroGeral}</p>}
          <Campo id="nome" rotulo="Nome" erro={erros.nome}>
            <input id="nome" type="text" value={form.nome} onChange={mudar("nome")} />
          </Campo>
          <Campo id="sobrenome" rotulo="Sobrenome" erro={erros.sobrenome}>
            <input id="sobrenome" type="text" value={form.sobrenome} onChange={mudar("sobrenome")} />
          </Campo>
          <Campo id="email" rotulo="E-mail" erro={erros.email}>
            <input id="email" type="email" value={form.email} onChange={mudar("email")} />
          </Campo>
          <Campo id="senha" rotulo={novo ? "Senha inicial" : "Nova senha"} erro={erros.senha}
            ajuda={novo ? "Mínimo de 8 caracteres. O professor pode trocar depois." : "Deixe em branco para manter a senha atual."}>
            <input id="senha" type="password" autoComplete="new-password" value={form.senha} onChange={mudar("senha")} />
          </Campo>
          {!novo && (
            <div className="campo">
              <label htmlFor="ativo"><input id="ativo" type="checkbox" checked={form.ativo} onChange={mudar("ativo")} /> Conta ativa</label>
            </div>
          )}
          <div className="acoes">
            <button className="botao principal" type="submit" disabled={enviando}>{novo ? "Cadastrar" : "Salvar alterações"}</button>
            <Link className="botao" to="/professores">Cancelar</Link>
          </div>
        </form>
      </section>
    </>
  );
}
