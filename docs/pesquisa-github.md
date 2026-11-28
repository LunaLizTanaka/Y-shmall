# Y'shmall — pesquisa inicial no GitHub

**Data do levantamento:** 28/11/2026  
**Escopo:** automação de uma mensagem por dia, em horário definido, para um grupo específico de um site ainda não identificado.

## 1. Conclusão preliminar

A solução mais promissora para começar é separar o projeto em duas partes:

1. **Agendamento:** um fluxo no [Activepieces](https://github.com/activepieces/activepieces), que possui gatilhos diários e expressões cron com fuso horário.
2. **Envio:** primeiro verificar se o site oferece uma API oficial ou integração permitida. Se não houver, avaliar [Playwright](https://github.com/microsoft/playwright) para controlar o navegador, desde que a automação da interface seja permitida pelo site.

Assim, o agendador não fica preso à tecnologia usada para enviar a mensagem. O site ainda precisa ser identificado antes da escolha final e antes de qualquer código de envio.

## 2. Projetos encontrados

### A. Activepieces — melhor candidato para o agendamento

**Repositório:** https://github.com/activepieces/activepieces  
**Licença indicada no README:** MIT para a Community Edition.  
**O que oferece:** plataforma visual de automação, com fluxos, integrações, código TypeScript/JavaScript e opção de auto-hospedagem.

Verificações no código-fonte:
- O gatilho **Every Day** permite escolher uma hora e um fuso horário. A implementação forma uma expressão cron diária. A opção pronta trabalha em horas inteiras.
- O gatilho **Cron Expression** aceita uma expressão cron de cinco campos e um fuso horário, permitindo escolher também o minuto exato.
- O README documenta instalação e auto-hospedagem.

Arquivos consultados:
- https://github.com/activepieces/activepieces/blob/main/README.md
- https://github.com/activepieces/activepieces/blob/main/packages/pieces/core/schedule/src/lib/triggers/every-day.trigger.ts
- https://github.com/activepieces/activepieces/blob/main/packages/pieces/core/schedule/src/lib/triggers/cron-expression.trigger.ts

**Avaliação:** é a opção inicial mais interessante para construir e visualizar a rotina. A licença MIT se refere ao software; isso não significa que a hospedagem em nuvem seja gratuita. Na auto-hospedagem, será necessário manter o serviço ligado em um equipamento ou servidor.

### B. n8n — alternativa visual mais completa

**Repositório:** https://github.com/n8n-io/n8n  
**Licença:** Sustainable Use License e licença Enterprise; é um projeto source-available/fair-code, não deve ser tratado como software MIT/Apache de código aberto.

O n8n possui o nó **Schedule Trigger**, que permite iniciar fluxos por intervalos e expressões cron. O README documenta auto-hospedagem com Docker.

Arquivos consultados:
- https://github.com/n8n-io/n8n/blob/master/README.md
- https://github.com/n8n-io/n8n/blob/master/packages/nodes-base/nodes/Schedule/ScheduleTrigger.node.ts

**Avaliação:** alternativa poderosa, mas o modelo de licença precisa ser considerado. Eu começaria testando o Activepieces antes de escolher o n8n.

### C. Playwright — automação do navegador

**Repositório:** https://github.com/microsoft/playwright  
**O que oferece:** biblioteca de automação para controlar Chromium, Firefox e WebKit. Pode abrir páginas, localizar elementos por seus rótulos/textos e interagir com formulários e botões.

Um recurso importante é salvar e reutilizar o estado autenticado do navegador. Isso pode evitar um novo login a cada execução, quando o site permitir esse método.

Documentação consultada:
- https://github.com/microsoft/playwright
- https://github.com/microsoft/playwright/blob/main/docs/src/auth.md

**Aviso de segurança:** o próprio guia do Playwright alerta que o arquivo de estado do navegador pode conter cookies e cabeçalhos capazes de permitir a personificação da conta. O guia recomenda manter esses arquivos fora do Git. Portanto, não colocar senhas, cookies, tokens ou arquivos de sessão no repositório; usar armazenamento secreto protegido no ambiente de execução.

**Avaliação:** candidato para a etapa de envio caso o site não tenha uma API oficial adequada. Não é, sozinho, um agendador de tarefas.

### D. Browserless — navegador remoto opcional

**Repositório:** https://github.com/browserless/browserless  
**O que oferece:** serviço de navegador headless que pode ser executado em Docker e acessado por bibliotecas como Playwright e Puppeteer.

O README apresenta execução local com Docker e também uma oferta de nuvem. Os recursos cloud destacados incluem itens premium; não considerar a hospedagem cloud como gratuita sem verificar o plano no momento da implantação.

**Avaliação:** não é necessário na primeira versão. Pode ser útil mais tarde se precisarmos separar o navegador do processo que controla a agenda.

### E. Playwright MCP — opção secundária

**Repositório:** https://github.com/microsoft/playwright-mcp  
**O que oferece:** servidor MCP que expõe recursos do Playwright para agentes de IA, permitindo explorar páginas por meio de uma estrutura acessível.

**Avaliação:** não é minha primeira escolha para uma rotina fixa de uma mensagem por dia. Um script Playwright convencional tende a ser mais simples e previsível para uma tarefa determinística.

## 3. Arquitetura sugerida

Fluxo proposto:

**Agendador diário → verificação de execução do dia → integração do site → confirmação do grupo → envio único → registro do resultado**

Ordem de preferência para o mecanismo de envio:

1. **API oficial do site:** preferível quando disponível e autorizada. Geralmente é mais estável do que depender da aparência da página.
2. **Integração existente:** usar uma integração oficial ou uma peça mantida pela comunidade, depois de revisar permissões e código.
3. **Playwright:** somente se a automação do navegador for permitida pelo site e não exigir contornar CAPTCHA, bloqueios ou controles antiabuso.

Cuidados que devem fazer parte da implementação:
- Usar o identificador estável do grupo, não apenas o nome exibido, sempre que o site fornecer um.
- Antes de enviar, conferir se o grupo aberto é realmente o grupo configurado.
- Ter um modo de teste/pré-visualização que não envie nada.
- Registrar data, horário, grupo, status e erro, sem registrar credenciais.
- Manter um controle de idempotência para que uma nova tentativa não envie outra mensagem no mesmo dia após um envio já confirmado.
- Não repetir automaticamente um envio quando o resultado for incerto; primeiro verificar no histórico do site se a mensagem foi enviada.
- Tratar falhas de login ou sessão expirada como falhas que precisam de intervenção, sem tentar contornar mecanismos de segurança.

## 4. Hospedagem e custo

O código do Activepieces e do Playwright pode ser usado sem pagar licença pelos projetos citados, mas a máquina que executa a automação precisa estar disponível no horário programado.

- **Chromebook desligado, suspenso ou sem conexão:** uma automação local não executará nesse período.
- **Auto-hospedagem:** pode evitar mensalidade de um serviço de automação, mas exige um equipamento/servidor ativo e manutenção.
- **Hospedagem em nuvem:** pode simplificar a execução contínua, mas não presumir que seja gratuita. Os limites e planos precisam ser verificados quando escolhermos o provedor.
- **Horário exato:** um agendador configurado com fuso horário e cron é a base adequada; a precisão real também depende do serviço de hospedagem e de sua fila de execução.

Ainda não escolhi um provedor de hospedagem para não recomendar um plano gratuito que possa ter mudado ou não sustentar o requisito de execução diária.

## 5. O que falta definir antes de programar

O dado mais importante é o **site de destino**. Ele determina:
- se existe API oficial;
- como autenticar de forma segura;
- como identificar o grupo corretamente;
- se o site permite automação;
- se a mensagem pode ser enviada diretamente ou depende da interface do navegador.

Depois de identificar o site, definiremos o horário e o fuso, o grupo, o texto da mensagem e se a rotina deve funcionar também aos fins de semana.

## 6. Estado dos testes

**O que foi verificado nesta etapa:** leitura do README e de arquivos-fonte dos repositórios listados; confirmação de que o repositório LunaLizTanaka/Y-shmall está acessível e aceita gravação.

**O que ainda não foi testado:** instalação ou execução do Activepieces, n8n, Playwright ou Browserless; login no site de destino; localização do grupo; envio real de uma mensagem; execução recorrente em hospedagem.

Não seria correto dizer que a automação está funcionando antes de conhecer o site e realizar esses testes. Esta entrega é uma pesquisa técnica inicial, não uma implementação pronta.

## 7. Referências principais

- Activepieces: https://github.com/activepieces/activepieces
- Activepieces — gatilho diário: https://github.com/activepieces/activepieces/blob/main/packages/pieces/core/schedule/src/lib/triggers/every-day.trigger.ts
- Activepieces — gatilho cron: https://github.com/activepieces/activepieces/blob/main/packages/pieces/core/schedule/src/lib/triggers/cron-expression.trigger.ts
- n8n: https://github.com/n8n-io/n8n
- n8n — Schedule Trigger: https://github.com/n8n-io/n8n/blob/master/packages/nodes-base/nodes/Schedule/ScheduleTrigger.node.ts
- Playwright: https://github.com/microsoft/playwright
- Playwright — autenticação e segurança do estado do navegador: https://github.com/microsoft/playwright/blob/main/docs/src/auth.md
- Browserless: https://github.com/browserless/browserless
- Playwright MCP: https://github.com/microsoft/playwright-mcp
