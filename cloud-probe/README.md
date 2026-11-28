# Y'shmall Cloud Probe v0.1.0

Diagnóstico não destrutivo do Ducks em um runner remoto do GitHub Actions usando Chromium e Playwright.

O workflow abre a Biblioteca Avant-Guard (ou outro link direto permitido) e verifica apenas a presença do formulário, campo de mensagem e botão de envio. Não faz login, não salva cookies, não lê o texto da conversa, não preenche campos e não envia mensagens.

O workflow é executado automaticamente uma vez ao receber esta branch e também pode ser iniciado manualmente em GitHub Actions. O relatório JSON não inclui o ID completo do chat nem o conteúdo da página.

Consulte docs/supabase-evaluation.md para as notas de arquitetura e limites ainda pendentes.
