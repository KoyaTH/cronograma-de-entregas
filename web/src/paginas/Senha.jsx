import { useState } from "react";
import { Link } from "react-router";
import { api } from "../api.js";
import { Cabecalho, Campo, useMensagens } from "../componentes.jsx";

export default function Senha() {
  const vazio = { atual: "", nova: "", confirmacao: "" };
  const [form, setForm] = useState(vazio);
  const [erros, setErros] = useState({});
  const { mostrar } = useMensagens();
  const mudar = (campo) => (e) => setForm({ ...form, [campo]: e.target.value });

  async function salvar(evento) {
    evento.preventDefault();
    setErros({});
    try {
      await api.post("/senha", form);
      setForm(vazio);
      mostrar("Senha alterada. Use a nova senha da próxima vez que entrar.");
    } catch (e) {
      setErros(e.erros || { geral: e.message });
    }
  }

  return (
    <>
      <Cabecalho titulo="Trocar senha" />
      <section className="caixa">
        <form className="formulario" onSubmit={salvar} noValidate>
          {erros.geral && <p className="erros-gerais" role="alert">{erros.geral}</p>}
          <Campo id="atual" rotulo="Senha atual" erro={erros.atual}>
            <input id="atual" type="password" autoComplete="current-password" value={form.atual} onChange={mudar("atual")} />
          </Campo>
          <Campo id="nova" rotulo="Nova senha" erro={erros.nova} ajuda="Mínimo de 8 caracteres, não pode ser só números.">
            <input id="nova" type="password" autoComplete="new-password" value={form.nova} onChange={mudar("nova")} />
          </Campo>
          <Campo id="confirmacao" rotulo="Repita a nova senha" erro={erros.confirmacao}>
            <input id="confirmacao" type="password" autoComplete="new-password" value={form.confirmacao} onChange={mudar("confirmacao")} />
          </Campo>
          <div className="acoes">
            <button className="botao principal" type="submit">Salvar nova senha</button>
            <Link className="botao" to="/">Cancelar</Link>
          </div>
        </form>
      </section>
    </>
  );
}
