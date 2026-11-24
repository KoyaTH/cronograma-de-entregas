import { useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router";
import { useSessao } from "../sessao.jsx";

export default function Entrar() {
  const { usuario, carregando, entrar } = useSessao();
  const [busca] = useSearchParams();
  const navegar = useNavigate();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  const destino = busca.get("proximo")?.startsWith("/") ? busca.get("proximo") : "/";
  if (!carregando && usuario) return <Navigate to={destino} replace />;

  async function enviar(evento) {
    evento.preventDefault();
    setEnviando(true);
    setErro("");
    try {
      await entrar(email, senha);
      navegar(destino, { replace: true });
    } catch (e) {
      setErro(e.message);
      setEnviando(false);
    }
  }

  return (
    <main className="tela-login">
      <div className="cartao-login">
        <div>
          <div className="marca"><span className="marca-icone" aria-hidden="true">✓</span>Cronograma de Entregas</div>
          <p className="legenda" style={{ marginTop: 6 }}>Prazos de documentos dos professores.</p>
        </div>
        <form className="formulario" onSubmit={enviar}>
          {erro && <p className="erros-gerais" role="alert">{erro}</p>}
          <div className="campo">
            <label htmlFor="email">E-mail</label>
            <input id="email" type="email" autoComplete="username" autoFocus required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="campo">
            <label htmlFor="senha">Senha</label>
            <input id="senha" type="password" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
          </div>
          <button className="botao principal" type="submit" disabled={enviando}>{enviando ? "Entrando…" : "Entrar"}</button>
        </form>
        <p className="legenda">Esqueceu a senha? Peça para a coordenação redefinir.</p>
      </div>
    </main>
  );
}
