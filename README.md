# Cronograma de Entregas

Sistema para a coordenação definir prazos de documentos para os professores,
acompanhar quem está devendo e ver um ranking de entregas.

**React** (telas, pasta `web/`) + **Node.js/Express** (servidor, pasta `server/`) + **SQLite**
(banco embutido no Node, nada para instalar).

## O que cada perfil faz

| | Coordenação | Professor |
|---|---|---|
| Cadastrar / desativar professores | ✔ | |
| Criar prazo (para um ou vários professores) | ✔ | só para si mesmo |
| Editar / excluir prazo | qualquer um | só os que ele mesmo criou |
| Enviar arquivos da entrega (vários por prazo) | | ✔ (só os próprios) |
| Remover um arquivo enviado por engano | ✔ | ✔ (só os próprios) |
| Desfazer entrega inteira (apaga todos os arquivos) | ✔ | |
| Ver cronograma, quem está devendo e ranking | ✔ | ✔ |
| Avisos no sistema (sininho) | de todos | dos próprios prazos |
| E-mail de novo prazo, prazo chegando, prazo vencido | | ✔ |

- **Horário exato**: entregar às 18:01 num prazo das 18:00 conta como atraso.
- **Vários arquivos por prazo**: até 10 por envio e 20 por prazo, 20 MB cada. A data da
  entrega é a do arquivo mais recente, então mandar um arquivo a mais depois do prazo deixa
  a entrega atrasada. Remover todos os arquivos volta o prazo para pendente.
- **Ranking** com três ordenações: pontos (+10 no prazo, +3 com atraso), total de
  entregas e % no prazo (entre os prazos que já venceram ou já foram entregues).

## Como rodar (Windows)

Precisa do **Node.js 22.13 ou mais novo** (versão LTS em https://nodejs.org).

Clique duas vezes em `iniciar.bat`. Ele instala tudo na primeira vez, prepara as
telas e abre http://localhost:3000.

Ou, no terminal:

```bash
npm install
```

```bash
npm run build
```

```bash
npm start
```

### Enquanto você programa

```bash
npm run dev
```

Abre as telas em http://localhost:5173 e o servidor em http://localhost:3000.
Ao salvar um arquivo, a tela e o servidor se atualizam sozinhos.

### Dados de exemplo

```bash
npm run exemplo
```

Cria a coordenação (`coordenacao@escola.test`), cinco professores
(`ana.ribeiro@escola.test`, etc.) e prazos de exemplo. A senha das contas de exemplo
está em `server/src/scripts/exemplo.js` (`SENHA_EXEMPLO`), ou seja, **é pública**:
o comando só roda num banco sem contas de verdade. Para apagar as contas de exemplo
(faz backup do banco antes, em `dados/backups/`):

```bash
npm run remover-exemplo
```

### Criar o administrador de verdade

```bash
npm run criar-admin
```

Pergunta nome, e-mail e senha no terminal.

## Lembretes por e-mail

Enquanto o servidor estiver ligado, ele verifica a cada 15 minutos e envia os avisos de
"prazo chegando" (48h antes) e "prazo vencido". Cada aviso sai uma vez só por prazo.
Para rodar uma verificação na hora:

```bash
npm run lembretes
```

### Ligar o envio de verdade (Gmail)

1. Ative a verificação em duas etapas na conta Google.
2. Crie uma **senha de app** em https://myaccount.google.com/apppasswords (16 letras).
3. No arquivo `.env`, preencha `EMAIL_HOST_USER` (seu Gmail) e `EMAIL_HOST_PASSWORD` (a senha de app).
4. Teste:

```bash
npm run testar-email -- seu@email.com
```

5. Feche e abra o `iniciar.bat` de novo.

Sem esses dois campos, os e-mails são salvos como arquivos `.eml` em
`dados/emails_enviados/` (modo teste). Endereços fictícios (`.test`, `.local`, etc.)
nunca recebem e-mail.

## Segurança

- **Senhas** guardadas com bcrypt. **Login** por cookie que scripts não leem, assinado com a
  `SECRET_KEY` do `.env`. Sem chave (ou com chave curta), o servidor cria uma aleatória e grava no `.env`.
- **Tentativas de login**: 5 senhas erradas numa conta em 15 min bloqueiam aquela conta por 15 min;
  20 erradas do mesmo IP bloqueiam o IP. Login certo zera o contador.
- **Arquivos**: só o professor do prazo, a coordenação e os colegas que ele escolher em
  "Quem pode abrir os arquivos" conseguem abrir. Os outros veem só quantos arquivos existem.
- **Cabeçalhos de segurança** em todas as respostas (`server/src/seguranca.js`, cada um comentado).
- **Antes de publicar**: rode `npm audit` (deve dar 0 vulnerabilidades), confira que não há contas
  de exemplo e use HTTPS (o túnel da Cloudflare já dá).

## Ver o banco de dados no VS Code

O banco é o arquivo `dados/cronograma.sqlite`. Com a extensão **SQLite** (alexcvzz.vscode-sqlite):

1. `Ctrl+Shift+P` → **SQLite: Open Database** → escolha `dados/cronograma.sqlite`.
2. Na barra lateral do Explorer aparece **SQLITE EXPLORER**. Abra o banco, clique com o botão
   direito numa tabela → **Show Table** para ver as linhas.
3. Para perguntas específicas: botão direito no banco → **New Query**, escreva o SQL e
   `Ctrl+Shift+P` → **SQLite: Run Query**. Exemplos:

```sql
-- Quem está devendo agora
SELECT u.nome, p.titulo, p.data_limite FROM prazos p JOIN usuarios u ON u.id = p.professor_id
 WHERE p.entregue_em IS NULL AND p.data_limite < strftime('%Y-%m-%dT%H:%M:%fZ', 'now');

-- Com quem cada entrega foi compartilhada
SELECT p.titulo, dono.nome AS dono, u.nome AS compartilhado_com FROM compartilhamentos c
  JOIN prazos p ON p.id = c.prazo_id JOIN usuarios dono ON dono.id = p.professor_id JOIN usuarios u ON u.id = c.professor_id;
```

Use só para **olhar**. Mudanças (apagar, editar) devem ser feitas pelas telas do sistema, que
conferem as regras e apagam os arquivos do disco junto. As datas ficam em UTC (3 horas a mais
que o horário de Brasília). As tabelas: `usuarios`, `prazos`, `arquivos`, `compartilhamentos`, `lembretes`.

## Testes

```bash
npm test
```

## Estrutura

```
server/src/
  index.js          liga o servidor e os lembretes
  app.js            junta as rotas
  config.js         lê o .env
  db.js             tabelas do SQLite
  regras.js         situação dos prazos, permissões, ranking, avisos
  email.js          envio de e-mails e lembretes
  auth.js           login (cookie) e checagem de permissão
  rotas/            endereços da API (/api/...)
  scripts/          exemplo, criar-admin, lembretes, testar-email
server/test/        testes automáticos
web/src/
  main.jsx          rotas das telas
  paginas/          uma tela por arquivo
  componentes.jsx   menu, listas, selos, campos
  api.js            conversa com o servidor
  estilo.css        visual (tema claro e escuro)
dados/              banco, arquivos enviados e e-mails de teste (criada sozinha)
```
