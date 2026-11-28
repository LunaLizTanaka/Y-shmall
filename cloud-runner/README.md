# Y'shmall Cloud Runner v0.2.0

Executor remoto Playwright do Ducks, desenvolvido em uma branch separada de `LunaLizTanaka/Y-shmall`.

## Estado desta etapa

- Projeto Supabase `yshmall-cloud` ativo no plano Free, região `sa-east-1`, ref `fvzcufehwpvpgzbdqgqj`.
- Banco para programações, grupos, preferências, fila e histórico; RLS por usuário.
- `pg_cron` verifica horários diariamente a cada minuto e cria ocorrências somente para usuários que ativarem execução em nuvem.
- Funções de fila também verificam o interruptor por usuário: nenhum item é reservado quando a execução em nuvem estiver desligada.
- Edge Function `yshmall-worker` valida identidade OIDC do GitHub Actions para as rotas do executor e sessão Supabase do usuário para guardar a sessão Ducks no Vault.
- Executor Playwright valida domínio, sessão, conversa, formulário, campo e botão antes de qualquer clique.
- CAPTCHA/challenge não é contornado. Falhas após o início do clique ficam como resultado incerto e não são repetidas automaticamente.
- Testes do executor e da sincronização local passaram: **8 testes aprovados, 0 falhas**.

**Ainda não está em produção e não envia mensagens por conta própria.** A extensão 1.3.3 está como prévia local; não foi integrada à branch principal. A `main` não foi modificada.

## Arquitetura

1. A extensão sincroniza mensagens e grupos com o Supabase.
2. O Supabase guarda programações, grupos, fila e histórico. Execução em nuvem começa desligada por usuário.
3. O `pg_cron` verifica horários a cada minuto e enfileira as ocorrências elegíveis.
4. O navegador remoto está limitado a disparo manual de teste. **Não há gatilho recorrente no GitHub Actions**, pois uma execução a cada poucos minutos poderia consumir a franquia gratuita e causar cobrança.
5. A sessão do Ducks, quando a integração for liberada, será entregue ao executor em memória pela Edge Function; não será gravada no repositório ou em artifacts.
6. O primeiro chat aguarda um segundo; mensagens seguintes seguem em sequência com um segundo de intervalo.

## Segurança

- Somente URLs HTTPS diretas de `duckapps.com.br/chat/...` e `app.duckapps.com.br/chat/...` são aceitas.
- Sessão só pode conter cookies e origens dos domínios permitidos.
- Senhas do Ducks não são solicitadas.
- Mensagens não são impressas nos logs.
- A fila nunca tenta repetir automaticamente um envio cujo resultado seja incerto.
- Pausar/excluir uma programação cancela itens diários ainda não enviados.
- O controle do envio e a captura da sessão estão desativados na prévia da extensão.

## Branch e ativação

- Branch: `cloud-runner/v0.2.0`.
- A `main` não foi alterada.
- Pushes na branch executam testes; disparos manuais do executor exigem confirmação explícita.
- O OIDC do executor está restrito ao workflow e à branch de desenvolvimento.
- Antes de qualquer integração à `main`, a Edge Function e o workflow precisam ser revisados e ajustados para a identidade correta.

## Custos e disponibilidade

- Cotação na criação: US$ 0/mês; plano Supabase Free, sem complementos pagos.
- Não há agendamento recorrente de navegador, para evitar consumo inesperado de minutos do GitHub Actions.
- O plano Free tem cotas e pode pausar projetos inativos; não há SLA de disponibilidade contínua.
- A execução automática só será liberada quando existir uma forma gratuita de iniciar o navegador na hora certa e após homologação end-to-end.
