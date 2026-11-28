# Autenticação do Ducks no executor em nuvem

O código deste teste fica no repositório **Y-shmall**. O navegador roda no runner hospedado do GitHub Actions, não no ChromeOS.

## O que o teste faz

- Abre uma conversa do Ducks usando uma sessão previamente autorizada.
- Verifica apenas se o compositor, o campo de mensagem e o botão de envio estão presentes.
- Não envia mensagens.
- Não salva cookies, conteúdo de conversas, capturas de tela ou HTML.
- Mantém o arquivo temporário de sessão no runner e o apaga ao terminar.
- Publica somente um relatório técnico reduzido.

## Estado desta versão

Esta configuração está somente na branch `cloud-runner/v0.1.0`; a branch `main` não foi alterada. O GitHub só habilita o disparo manual de um workflow `workflow_dispatch` depois que o arquivo do workflow também existe na branch padrão. Portanto, o botão **Run workflow** ainda não estará disponível nesta etapa. Primeiro será necessário revisar e aprovar a inclusão do workflow na branch padrão.

O procedimento local de exportação da sessão também ainda não foi preparado. **Não crie o segredo e não exporte cookies por enquanto.**

## Segredo necessário

O workflow espera um GitHub Actions repository secret chamado `DUCKS_STORAGE_STATE_B64`. O valor deve ser um `storageState` do Playwright em JSON, codificado em Base64. Ele contém credenciais de sessão que permitem acessar a conta e deve ser tratado como uma senha.

**Nunca** coloque esse conteúdo em arquivos do repositório, issues, comentários, mensagens de commit ou nesta conversa. Não compartilhe o arquivo de sessão comigo. Configure o segredo diretamente em:

`Y-shmall → Settings → Secrets and variables → Actions → New repository secret`

Nome: `DUCKS_STORAGE_STATE_B64`

A exportação segura da sessão ainda precisa ser feita por um procedimento local controlado. Não execute o workflow antes de criar o segredo. Se a sessão expirar, revogue a sessão no Ducks (ou encerre as sessões ativas na conta, se o site oferecer essa opção) e faça uma nova configuração.

## Como iniciar o teste

1. Abra a aba **Actions** do repositório Y-shmall.
2. Selecione **Y'shmall — verificar autenticação do Ducks**.
3. Escolha a branch `cloud-runner/v0.1.0`.
4. Clique em **Run workflow** e informe o link da conversa.
5. Confira o relatório do job.

O workflow é iniciado manualmente; não há gatilho automático por push ou por pull request. A execução deve continuar restrita a código que você revisou e controla.
