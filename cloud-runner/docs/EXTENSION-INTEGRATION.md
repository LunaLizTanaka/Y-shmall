# Integração da extensão com a nuvem

## Situação atual

A prévia local 1.3.3 adiciona a aba **Nuvem**, identidade anônima Supabase e sincronização de programações, grupos e relações. As funções manuais e locais da 1.3.2 permanecem como base.

A sincronização usa os identificadores locais em `dailySchedules[].id` e `messageGroups[].id` para preencher `client_id`, com unicidade por usuário no banco. Depois da primeira conexão, mudanças locais em programações e grupos acionam sincronização em série.

## Autenticação anônima

O projeto precisa ter habilitada a opção:
1. Authentication
2. Sign In / Providers
3. Anonymous Sign-Ins

Isso não exige SMTP. A identidade anônima é vinculada ao perfil local do navegador e pode não ser recuperável se os dados da extensão forem apagados. Antes de produção, é necessário vincular um método de login recuperável ou criar backup/exportação restaurável.

## Sessão do Ducks

A captura da sessão está implementada no módulo de sincronização, mas o botão permanece desativado na prévia. Nenhum cookie ou sessão real foi enviado ao Vault. Quando a função for liberada, ela deve:
- exigir uma aba ativa do Ducks já autenticada;
- capturar somente cookies e storage dos domínios permitidos;
- enviar o estado diretamente para `/functions/v1/yshmall-worker/store-session`;
- nunca imprimir/exportar a sessão em logs, issues, commits ou artifacts.

## Execução

A execução em nuvem está desligada e bloqueada na interface. O banco verifica `cloud_execution_enabled` no agendador diário, na enfileiração de grupos e na reserva de tarefas do executor. Portanto, chamar uma função RPC isoladamente não deve ativar envios.

O histórico remoto já tem tabela e formato preparado; o painel continua usando o histórico local enquanto o executor estiver bloqueado.

## Custo do navegador remoto

O workflow do GitHub Actions não possui cron recorrente. Rodar um navegador Chromium a cada cinco minutos pode consumir milhares de minutos mensais e ultrapassar a franquia gratuita. O executor permanece limitado a testes manuais até que uma alternativa agendada e gratuita seja confirmada.

## Verificações ainda necessárias

- habilitar e testar autenticação anônima e renovação de token;
- testar isolamento RLS com usuários diferentes;
- confirmar sincronização de criar/editar/pausar/excluir mensagens e grupos;
- adicionar uma forma recuperável para a identidade anônima;
- homologar armazenamento de sessão no Vault;
- obter uma solução de navegador agendado com custo gratuito confirmado;
- testar login real no navegador remoto sem contornar challenge/CAPTCHA;
- enviar uma mensagem de teste autorizada e conferir histórico;
- simular interrupção durante o clique e garantir resultado incerto sem duplicação.

Não integrar o workflow ou a Edge Function de desenvolvimento à `main` sem revisão e autorização.
