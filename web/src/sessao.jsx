import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "./api.js";

const ContextoSessao = createContext(null);

/** Guarda quem está logado e o número de avisos do sininho. */
export function ProvedorSessao({ children }) {
  const [estado, setEstado] = useState({ carregando: true, usuario: null, avisos: { total: 0, temAtrasados: false } });

  const recarregar = useCallback(async () => {
    try {
      const dados = await api.get("/eu");
      setEstado({ carregando: false, usuario: dados.usuario, avisos: dados.avisos || { total: 0, temAtrasados: false } });
    } catch {
      setEstado((e) => ({ ...e, carregando: false }));
    }
  }, []);

  useEffect(() => {
    recarregar();
    const expirou = () => setEstado((e) => ({ ...e, usuario: null }));
    window.addEventListener("sessao-expirada", expirou);
    return () => window.removeEventListener("sessao-expirada", expirou);
  }, [recarregar]);

  const entrar = async (email, senha) => {
    await api.post("/entrar", { email, senha });
    await recarregar();
  };
  const sair = async () => {
    await api.post("/sair").catch(() => {});
    setEstado({ carregando: false, usuario: null, saiu: true, avisos: { total: 0, temAtrasados: false } });
  };

  return <ContextoSessao.Provider value={{ ...estado, entrar, sair, recarregar }}>{children}</ContextoSessao.Provider>;
}

export const useSessao = () => useContext(ContextoSessao);

/** Busca dados da API e recarrega quando `url` muda. */
export function useApi(url) {
  const [estado, setEstado] = useState({ dados: null, erro: null, carregando: true });
  const [versao, setVersao] = useState(0);

  useEffect(() => {
    let ativo = true;
    setEstado((e) => ({ ...e, carregando: true }));
    api.get(url).then(
      (dados) => ativo && setEstado({ dados, erro: null, carregando: false }),
      (erro) => ativo && setEstado({ dados: null, erro, carregando: false }),
    );
    return () => { ativo = false; };
  }, [url, versao]);

  return { ...estado, recarregar: () => setVersao((v) => v + 1) };
}
