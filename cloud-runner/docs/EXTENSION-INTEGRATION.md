# Integração da extensão com a nuvem

## Situação atual

O backend de dados e o executor remoto estão preparados, mas a extensão 1.3.2 ainda mantém horários, grupos e histórico no armazenamento local do Chrome. A sincronização visual e funcional ainda não foi incorporada ao pacote da extensão.

## Autenticação sem serviço de e-mail pago

O caminho gratuito planejado é o login anônimo do Supabase Auth. No projeto `yshmall-cloud`, habilite:

1. Authentication
2. Sign In / Providers
3. Anonymous Sign-Ins

A extensão precisará criar e renovar a sessão anônima por HTTPS, armazenando os tokens de acesso no armazenamento privado da extensão, nunca em Issues, commits ou mensagens de chat.

**Limitação:** contas anônimas dependem da sessão guardada no navegador. Se os dados da extensão forem apagados, reinstalados em outro dispositivo ou perdidos, essa identidade pode não ser recuperável. Antes de uso real, será necessário adicionar uma forma de vincular a conta a um método de login recuperável ou fornecer exportação/backup restaurável.

## Sessão do Ducks

A extensão deverá:

- exigir que a pessoa já esteja conectada ao Ducks em uma aba legítima;
- capturar os cookies e os dados de armazenamento apenas dos domínios permitidos;
- enviar o estado diretamente para `/functions/v1/yshmall-worker/store-session`, autenticado pela própria sessão Supabase;
- nunca imprimir ou exportar a sessão em logs, issues ou artifacts.

O backend guarda o estado no Supabase Vault. Nenhuma senha do Ducks deve ser solicitada.

## Mapeamento de dados

- `dailySchedules[].id` → `scheduled_messages.client_id`
- `messageGroups[].id` → `message_groups.client_id`
- `dailySchedules[].groupIds` → `message_group_members`
- `dailySchedules[].time` → `scheduled_messages.daily_time`
- Fuso horário → `user_automation_settings.time_zone`

Os campos `client_id` já foram adicionados com unicidade por usuário para permitir sincronização idempotente sem duplicar registros.

## Regras de execução planejadas

- Enquanto a execução na nuvem estiver desligada, os alarmes locais atuais da extensão continuam funcionando.
- Ao ativar a nuvem, a extensão sincroniza programações, grupos e associações antes de mudar o sinalizador no banco.
- A execução de grupo chamará `rpc/enqueue_message_group` quando o modo em nuvem for liberado.
- O histórico remoto precisa ser convertido para o formato que a tela Histórico 1.3.2 já entende.
- O envio manual continua local, a menos que seja implementado separadamente.
- Desativar a execução na nuvem deve pausar o cron para aquele usuário e impedir novos claims diários.

## Segurança e validação antes de ativar

O fluxo só poderá ser considerado pronto depois de testar:
- autenticação anônima e renovação do token;
- isolamento RLS entre usuários;
- sincronização criar/editar/pausar/excluir programação;
- grupos e ordem de mensagens;
- captura e armazenamento da sessão no Vault;
- login válido no navegador remoto;
- envio de uma mensagem de teste em chat autorizado;
- histórico e resultado incerto após interrupção.

O workflow e a Edge Function de desenvolvimento não devem ser integrados à `main` sem revisar esses pontos.
