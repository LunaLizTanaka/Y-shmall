# Estudo de caso: OOC.AI Daily Check-in

**Data da análise:** 28/11/2026  
**Projeto de referência:** [LunaLizTanaka/ooc-checkin-manager](https://github.com/LunaLizTanaka/ooc-checkin-manager)  
**Versão indicada pelo README atual desse repositório:** alpha.27 (0.5.27)  
**Página registrada na documentação anterior:** https://ooc.ai/credit?creditTab=free

## 1. O que foi analisado

Usei três fontes do projeto de check-in já existente:
- README atual e código da extensão alpha.27;
- documentação técnica sobre reconhecimento do cartão Daily check-in;
- documentação do fluxo multi-conta e dos testes.

A documentação anterior do projeto registra uma captura feita em 06/11/2026 na página `ooc.ai/credit?creditTab=free`. Nela, o cartão exibia:
- `Daily check-in`;
- `Check in daily for 300 Credits`;
- `You can only check in once per day to claim bonus Credits.`;
- o estado `Checked in` quando o check-in já estava concluído.

**Limite da inspeção:** nesta etapa não foi feita uma nova navegação ao vivo na página `ooc.ai`. O resultado abaixo é uma análise do código e da documentação do repositório, incluindo a captura histórica descrita nele. Portanto, não deve ser interpretado como confirmação de que a interface atual do OOC.AI continua idêntica.

## 2. Como o OOC Check-in Helper identifica a ação correta

O detector não usa coordenadas fixas nem clica em qualquer texto parecido.

Na alpha.27:
1. Confere se a página pertence ao domínio `ooc.ai` ou `www.ooc.ai` e se o caminho é `/credit`.
2. Aguarda a aplicação carregar.
3. Procura um texto visível que corresponda a `Check in` ou `Check-in`.
4. Resolve o controle clicável próximo ao texto, privilegiando elementos semânticos reais, como botão ou link.
5. Exige um único alvo visível, habilitado e não coberto por outro elemento.
6. Se houver zero ou vários candidatos, ou se o alvo estiver desabilitado/coberto, não clica.

Isso é um bom modelo para uma mensagem em grupo: primeiro verificar que a página e o alvo são os esperados; não executar uma ação quando o destino estiver ambíguo.

## 3. Como confirma o resultado

O projeto distingue três fatos diferentes:
- **ação disponível:** existe um controle único e válido;
- **ação tentada:** o clique foi realizado;
- **ação confirmada:** o cartão Daily check-in mostra o estado persistente `Checked in` dentro do cartão esperado, com um único botão nativo desabilitado.

A alpha.27 observa o DOM após o clique e reexamina o cartão. A extensão só retorna confirmação quando reconhece o estado persistente. Ela ignora:
- pop-ups comuns de recomendação/história;
- a mensagem transitória `Check-in Credits added!`;
- cor cinza ou aparência visual isolada;
- a mera ausência do botão;
- o fato de o clique ter sido executado.

O detector atual usa um observador de mutações do DOM e aguarda até 12 segundos pela confirmação. Se ela não aparecer, o resultado continua inconclusivo.

**Lição principal:** um botão pressionado não significa que a operação foi concluída. A automação precisa observar uma confirmação posterior que esteja vinculada ao objeto certo.

## 4. Proteção contra ação duplicada

O fluxo grava a fase `click_started` antes de autorizar a ação no site.

Se o processo for interrompido depois dessa gravação:
- a recuperação consulta novamente o estado do cartão;
- se encontrar `Checked in`, registra a conclusão;
- se não encontrar, registra resultado incerto;
- não repete o clique automaticamente.

Esse comportamento evita que um timeout ou fechamento inesperado da aba gere uma segunda tentativa sem saber se a primeira já funcionou.

Para mensagens, a mesma ideia é ainda mais importante: uma falha de rede pode ocorrer depois que o servidor recebeu a mensagem, mas antes de a automação receber a confirmação. Reenviar cegamente poderia duplicar a publicação.

## 5. O que o projeto não faz

O helper atual é uma extensão Chrome iniciada pela interface da própria extensão. O código atual não implementa um agendador diário recorrente.

O projeto também não comprova a existência de uma API pública documentada para o check-in. Sua pesquisa registra que exemplos de outros serviços não autorizam reproduzir chamadas internas do OOC.AI.

A versão atual do README informa:
- alpha.27 / 0.5.27;
- 118 testes automatizados aprovados na CI;
- teste real multi-conta ainda incompleto;
- no último teste relatado, a fila parou após a quarta conta e exigiu ação manual para iniciar a quinta.

Portanto, não devemos dizer que o helper atual executa sem supervisão diária ou que toda a sequência multi-conta está validada.

## 6. Como reaproveitar a arquitetura para mensagens diárias

O novo projeto deve separar o relógio do executor da ação:

`Agendador → verificação da execução do dia → abertura do grupo → confirmação do destino → envio único → confirmação da mensagem → registro`

### Etapa A — agendamento

Usar um agendador com horário e fuso definidos. O gatilho diário não deve ser confundido com o mecanismo que interage com a página.

### Etapa B — confirmar o grupo

Abrir o endereço do grupo configurado e verificar um identificador estável do grupo, quando disponível. O nome visual sozinho pode não ser suficiente, pois grupos podem ter nomes parecidos.

### Etapa C — verificar a composição da mensagem

Antes de enviar, confirmar que:
- a sessão está autenticada;
- a conversa corresponde ao grupo configurado;
- existe exatamente um campo de composição válido;
- o texto da mensagem corresponde ao conteúdo programado;
- a mensagem ainda não foi enviada para aquele grupo naquela data.

Se houver uma API oficial documentada e autorizada, ela deve ser avaliada antes da automação visual. Não presumir ou reproduzir endpoints internos não documentados.

### Etapa D — envio e confirmação

Registrar a tentativa antes de acionar o envio. Depois, verificar uma evidência vinculada à conversa correta, como a mensagem recém-aparecida no histórico com texto, grupo e referência temporal compatíveis.

Não tratar o clique em “Enviar”, o desaparecimento do campo ou um indicador genérico de carregamento como confirmação.

### Etapa E — recuperação sem duplicação

Se a execução parar depois da tentativa:
- consultar o histórico do grupo;
- procurar a mensagem já enviada por conteúdo, destino e janela temporal;
- se houver evidência de que foi publicada, marcar como concluída;
- se o resultado for incerto, pausar para verificação em vez de enviar outra vez.

Uma chave de idempotência interna pode usar data local + identificador do grupo + identificador da tarefa. Se o próprio site oferecer um identificador de mensagem ou chave idempotente oficial, preferir o mecanismo documentado.

## 7. O que pode e o que não pode ser reaproveitado

| Padrão do check-in | Aplicação ao envio de mensagens |
|---|---|
| Conferir domínio e caminho | Conferir domínio, caminho e grupo |
| Achar um único controle semântico | Achar o campo e o botão de envio corretos |
| Recusar alvos ambíguos | Recusar conversa/campo ambíguos |
| Registrar `click_started` antes da ação | Registrar `send_started` antes do envio |
| Confirmar o estado persistente `Checked in` | Confirmar a mensagem no histórico do grupo |
| Não repetir após resultado incerto | Não reenviar uma mensagem sem verificar o histórico |
| Registrar o resultado final | Registrar grupo, data, status e erro sem credenciais |

Não devemos copiar seletores ou critérios específicos de check-in para o compositor de mensagens. São operações e elementos diferentes; a interface real do site de mensagens precisa ser inspecionada separadamente.

## 8. Nota sobre o site que está aberto no navegador

A aba de navegador disponível nesta conversa está no domínio `duckapps.com.br`, na comunidade `Y'shmall RPG` e em uma página de detalhes de chat. O conteúdo visível inclui um painel chamado `Check-in diário`, com o estado `Feito hoje` e uma sequência de dias.

Esse é um domínio diferente do endereço `ooc.ai` usado pelo repositório OOC Check-in Manager. Não vou presumir que os dois sites sejam o mesmo serviço ou que compartilhem API, login, DOM ou regras. O painel observado em Ducks pode ser um segundo exemplo útil, especialmente porque a automação final parece envolver mensagens em um grupo.

Para implementação, precisamos confirmar qual domínio e qual URL de grupo serão o destino real.

## 9. Próxima etapa recomendada

Antes de implementar:
1. Confirmar se o site final é `ooc.ai` ou `duckapps.com.br`.
2. Inspecionar a página exata do grupo e identificar como mensagens aparecem no histórico.
3. Verificar se há integração ou API oficial disponível.
4. Fazer uma prova local apenas de leitura/pré-visualização: identificar a conversa, o compositor e mensagens existentes, sem enviar nada.
5. Só então preparar o fluxo de envio, com confirmação e proteção contra duplicação.

## 10. Fontes internas e código consultados

Repositório OOC Check-in Manager:
- https://github.com/LunaLizTanaka/ooc-checkin-manager
- https://github.com/LunaLizTanaka/ooc-checkin-manager/blob/main/README.md
- https://github.com/LunaLizTanaka/ooc-checkin-manager/blob/main/extension/checkin-detector.js
- https://github.com/LunaLizTanaka/ooc-checkin-manager/blob/main/extension/background.js
- https://github.com/LunaLizTanaka/ooc-checkin-manager/blob/main/extension/ooc-daily-checkin-diagnostic.js
- https://github.com/LunaLizTanaka/ooc-checkin-manager/blob/main/docs/ooc-checkin-completed-detection.md
- https://github.com/LunaLizTanaka/ooc-checkin-manager/blob/main/docs/alpha27-persistent-checkin-confirmation.md
- https://github.com/LunaLizTanaka/ooc-checkin-manager/blob/main/docs/multi-account-queue.md
- https://github.com/LunaLizTanaka/ooc-checkin-manager/blob/main/docs/automation-methods-research.md

**Estado desta entrega:** análise documental concluída e recomendação de arquitetura registrada. Nenhum código do OOC Check-in Manager foi alterado, nenhuma credencial foi acessada e nenhuma mensagem foi enviada.
