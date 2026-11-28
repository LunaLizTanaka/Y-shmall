# Y'shmall Cloud Runner v0.2.0

Executor remoto de mensagens do Ducks, desenvolvido em uma branch separada do repositório `LunaLizTanaka/Y-shmall`.

## Estado desta etapa

- Projeto Supabase `yshmall-cloud` criado no plano Free, região `sa-east-1`, ref `fvzcufehwpvpgzbdqgqj`.
- Banco preparado para mensagens, grupos, associações, preferências do usuário, fila e histórico.
- RLS ativada nas tabelas públicas; os registros pertencem ao usuário autenticado.
- Rotina `pg_cron` configurada para verificar programações diárias a cada minuto e enfileirar ocorrências com chave idempotente.
- Edge Function `yshmall-worker` implantada para autenticar chamadas do executor usando OIDC do GitHub Actions.
- A sessão do Ducks pode ser guardada de forma criptografada no Supabase Vault, mas nenhuma sessão real foi enviada ou gravada.
- Executor Playwright criado com validação de domínio, sessão, conversa, formulário, campo e botão antes de qualquer clique.
- Workflow validado em GitHub Actions: **5 testes aprovados, 0 falhas**.

**Ainda não está em produção e não envia mensagens por conta própria.** A extensão 1.3.2 continua sendo a versão local de referência. A `main` não foi modificada.

## Arquitetura

1. A extensão será responsável por editar mensagens e horários, sincronizar grupos e mostrar o histórico.
2. O Supabase guardará programações, grupos, próximos horários, fila e histórico. A execução na nuvem começa desativada por usuário.
3. O `pg_cron` verifica os horários a cada minuto e enfileira as ocorrências elegíveis.
4. GitHub Actions executará o navegador remoto a cada cinco minutos depois que o workflow for integrado à branch padrão. O início efetivo pode atrasar.
5. A sessão do Ducks será entregue ao executor em memória, via Edge Function protegida por OIDC temporário. A sessão não é gravada no repositório nem como artifact.
6. O primeiro chat aguarda um segundo; os próximos seguem em sequência, com um segundo entre mensagens.

## Segurança

- Somente URLs HTTPS diretas de `duckapps.com.br/chat/...` e `app.duckapps.com.br/chat/...` são aceitas.
- A sessão só pode conter cookies e origens desses domínios.
- Senhas do Ducks não são solicitadas pelo executor.
- CAPTCHA ou challenge não é contornado; a tentativa é interrompida sem envio.
- Se a falha ocorrer antes do clique, a tarefa é registrada como falha. Se ocorrer depois do início do envio, fica como incerta e não é repetida automaticamente.
- Pausar ou excluir uma programação cancela itens diários ainda não enviados.
- Texto das mensagens, cookies e conteúdo das conversas não são registrados nos logs.

## Integração da extensão pendente

A extensão ainda precisa de uma camada de autenticação e sincronização. O desenho e os requisitos estão em [EXTENSION-INTEGRATION.md](docs/EXTENSION-INTEGRATION.md). A extensão 1.3.2 não foi substituída nem modificada por esta branch.

## Branch e ativação

- Branch: `cloud-runner/v0.2.0`.
- A `main` não foi alterada.
- O workflow executa os testes em cada push para a branch de desenvolvimento.
- O workflow não possui gatilho recorrente; o envio só pode ser testado por disparo manual autorizado.
- A Edge Function está restrita temporariamente ao workflow manual desta branch. Antes de qualquer merge, ela precisa ser atualizada para aceitar a identidade OIDC da branch padrão.
- O envio real permanece desativado: o workflow só é manual e a função de nuvem está restrita à identidade da branch de desenvolvimento.

## Custos e limites

O projeto foi criado com cotação de US$ 0/mês e permanece no plano Free. Não foram adicionados complementos pagos, SMTP pago, domínios extras ou instâncias de navegador pagas. O projeto continua sujeito às cotas e às regras de pausa por inatividade do Supabase Free; não há garantia de disponibilidade contínua.
