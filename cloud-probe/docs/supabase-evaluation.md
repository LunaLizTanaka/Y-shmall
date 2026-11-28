# Avaliação do Supabase para o Y'shmall

## O que a documentação oficial confirma

A documentação atual do Supabase descreve o uso de `pg_cron` junto de `pg_net` para chamar uma Edge Function periodicamente. O exemplo oficial agenda uma chamada a cada minuto. O guia de Cron também mostra intervalos em segundos em projetos com versões compatíveis de Postgres.

Fontes oficiais consultadas:

- https://supabase.com/docs/guides/functions/schedule-functions
- https://supabase.com/docs/guides/database/extensions/pg_net
- https://supabase.com/docs/guides/cron
- https://supabase.com/docs/guides/cron/quickstart

## Papel sugerido

- Supabase: guardar configurações privadas, programações, estado das tentativas e histórico.
- Supabase Cron: identificar tarefas vencidas e solicitar a execução.
- GitHub Actions: iniciar um runner temporário com Chromium + Playwright.
- Playwright: abrir a conversa e interagir apenas com os controles que forem confirmados.

## Limites ainda não verificados

- Não foi criado um projeto Supabase específico para Y'shmall.
- O projeto Supabase atualmente visível na conta tem outro propósito (`my-character-pomodoro`) e está inativo; não deve ser reutilizado.
- O valor de um novo projeto precisa ser cotado para a organização escolhida antes de qualquer criação.
- A execução real no GitHub Actions ainda depende de publicar o workflow no repositório, com aprovação explícita da proprietária.
- A autenticação do Ducks não foi importada nem armazenada. O teste inicial é sem login e não envia mensagens.
- O comportamento do site perante navegadores automatizados e a permissão para automação precisam ser verificados sem contornar CAPTCHA, bloqueios ou outras proteções.

## Regra de segurança

Nunca salvar senha, cookies, tokens de sessão ou arquivos `storageState` no repositório. Não imprimir conteúdo do chat nos logs. Não repetir automaticamente uma tentativa cujo resultado seja incerto.
