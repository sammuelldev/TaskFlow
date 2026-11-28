# TaskFlow com contas individuais

O Firebase Authentication cuida do e-mail e senha. O navegador envia um token de identidade em cada chamada HTTP. O Express verifica esse token com o Firebase Admin SDK e obtém o UID da pessoa. As quatro rotas usam a coleção usuarios/{uid}/tarefas. Tarefas antigas da lista compartilhada permanecem na coleção anterior, sem atribuição automática a nenhuma conta.

## Configurar no Windows

1. Extraia esta versão em uma pasta nova e abra a pasta taskflow no VS Code.
2. No console Firebase, habilite Authentication → E-mail/senha. Em Configurações do projeto → Geral → Seus aplicativos, registre um aplicativo Web. Copie o objeto público firebaseConfig para frontend/config.js. A variável apiBase fica vazia para uso local.
3. Use o banco Firestore (default) em modo de produção. Mova a chave privada que você já configurou para backend/credenciais/firebase-admin.json desta versão. Nunca publique essa pasta.
4. Na pasta backend, abra o PowerShell e execute um comando por vez. Use Node.js 24.12 ou superior.

```powershell
npm.cmd ci
npm.cmd start
```

Abra http://127.0.0.1:3000 e mantenha o terminal aberto. Clique em Criar conta para cadastrar o primeiro usuário.

## Publicar o projeto

- Envie o código ao GitHub por Git, mantendo o .gitignore. Confira os arquivos preparados antes de fazer commit. A chave e node_modules ficam fora do repositório.
- No Render crie um Web Service do repositório. Use backend como Root Directory, npm ci como Build Command e npm start como Start Command. Em Secret Files adicione firebase-admin.json com o conteúdo do JSON privado. Em Environment defina GOOGLE_APPLICATION_CREDENTIALS como /etc/secrets/firebase-admin.json e FRONTEND_ORIGIN como https://SEU-USUARIO.github.io (sem barra final e sem o caminho do repositório). O servidor usa a porta fornecida pelo Render.
- Em frontend/config.js preencha apiBase com a URL HTTPS do serviço Render, sem barra final. Faça commit dessa alteração na branch main.
- Em Settings → Pages escolha GitHub Actions. Execute a ação Publicar interface em Actions. O fluxo envia apenas frontend.
- No Firebase Authentication → Configurações → Domínios autorizados, adicione o host SEU-USUARIO.github.io para a interface publicada. Mantenha a chave do Admin somente no servidor.

## Teste com duas contas

1. Entre como A e cadastre uma tarefa. Atualize a página e confirme que ela continua na lista.
2. Abra uma janela privada ou use outro aparelho. Crie a conta B. A lista deve começar vazia.
3. Crie outra tarefa em B e atualize a página de A. Cada pessoa deve ver apenas sua própria tarefa.
4. Entre como A no outro aparelho. A tarefa de A deve aparecer. Marque como concluída, atualize a primeira janela e confira o status e os contadores.
5. Reabra a tarefa, teste os filtros e confirme a exclusão. Atualize a página e confira também a conta B.

Para a apresentação, abra a aba Network do navegador e mostre o método, a rota e o status de uma chamada. Mantenha os tokens e credenciais fechados. GET lista, POST cria, PATCH altera a conclusão e DELETE exclui. A API devolve 401 para chamadas sem uma sessão válida.
