# Simulador

O simulador estima a economia com energia solar pelas regras da Lei 14.300 e leva o visitante ao pedido de proposta.

A precisão vem de quem mora na casa: a conta de luz, os horários de consumo e o sol no telhado são dados que nenhuma base pública traz e que custam poucos cliques para responder. Por isso as perguntas ficam no início, antes do primeiro resultado, e todas aceitam “não sei”.

## Fluxo

```
/simulador                    formulário único, em cinco partes
   │  Ver minha economia
   ▼
/simulador/resultado          economia, retorno, Fio B e pedido de proposta
   │  Revisar minhas respostas
   └─► /simulador             mesmo formulário, com as respostas preenchidas
```

Arquivos principais:

| Arquivo | Responsabilidade |
| --- | --- |
| `src/pages/publico/Simulador.tsx` | Página: apresentação, formulário e explicação das fontes |
| `src/components/simulador/FormularioSimulacao.tsx` | Estado do formulário, consulta do CEP, envio e erros |
| `src/components/simulador/SecoesDoFormulario.tsx` | As cinco partes do formulário |
| `src/components/simulador/dadosDaSimulacao.ts` | Tipo dos dados digitados, conferência e montagem do pedido à API |
| `src/components/simulador/IlustracoesDoTelhado.tsx` | Desenhos das horas de sol e da direção do telhado |
| `src/utils/meses.ts` | Meses na ordem da conta: os possíveis para a conta e os 12 a partir dela |
| `src/dados/perguntasDoSimulador.ts` | Rótulos das opções, compartilhados com a área restrita |
| `src/pages/publico/ResultadoSimulacao.tsx` | Tela de resultado |
| `src/components/simulador/BlocosDoResultado.tsx` | Alertas, cartões e premissas, compartilhados com as telas da equipe |
| `src/components/simulador/ExplicacaoDoFioB.tsx` | Explicação do Fio B, compartilhada com o detalhe da simulação e o orçamento |
| `src/components/simulador/ExplicacaoDaBandeira.tsx` | Bandeira tarifária mês a mês, no detalhe da simulação e no orçamento |
| `src/components/simulador/PedidoDeProposta.tsx` | Formulário do pedido de proposta |

## Perguntas

Cada dado é pedido uma vez só.

| Parte | Pergunta | Campo na API | Sem resposta |
| --- | --- | --- | --- |
| 1. Onde fica o imóvel | CEP | `cep` | Obrigatório |
| | Distribuidora, quando o município tem mais de uma | `distribuidora` | Vem marcada a mais comum, quando a API indica uma |
| | Tipo de imóvel | `subgrupo` | Vem marcado Residencial |
| 2. Sua conta de luz | Tipo de ligação | `tipoLigacao` | Obrigatório |
| | Consumo da última conta | `consumoMedioKwh` e `conta.consumoKwh` | Obrigatório |
| | Valor total da conta | `conta.valorReais` | Usa a tarifa oficial com os impostos do estado |
| | De que mês é a conta (opcional, junto da conta) | `conta.mesReferencia` e `historicoDeConsumo.mesMaisRecente` | Sem ele, a bandeira da conta é estimada pela média de 12 meses; e o histórico de 12 meses não abre |
| | Iluminação pública | `conta.iluminacaoPublicaReais` | Não desconta nada |
| | Consumo dos últimos 12 meses (recolhido): o mês da conta, escolhido acima, e os 11 anteriores | `historicoDeConsumo` | Repete o consumo informado nos 12 meses |
| 3. Como você usa a energia | Quando a casa mais usa energia | `perfilDeConsumo` | “Não sei”: simultaneidade típica |
| | Aumento previsto de consumo | `aumentoPrevistoKwh` | Sem aumento |
| 4. Seu telhado | Horas de sol direto | `telhado.horasDeSol` | “Não sei”: sem desconto |
| | Inclinação | `telhado.inclinacao` | “Não sei”: sem desconto |
| | Direção do telhado, só fora do plano | `telhado.orientacao` | “Não sei”: sem desconto. Com inclinação plana, a pergunta some e vai `plano` |
| | Onde os módulos seriam instalados | `telhado.tipo` | “Não sei”. Dado informativo para a equipe |
| | Área livre | `telhado.areaM2` | Sem limite de módulos |
| 5. Para terminar | Já tem energia solar e data do pedido de ligação | `solarExistente.protocoloEm` | Informativo para a equipe: o sistema novo entra sempre na regra atual (GD II), e o resultado traz o aviso `AMPLIACAO_NA_REGRA_ATUAL` |
| | Como prefere pagar | `pagamentoPreferido` | “Não sei”. Dado informativo para a equipe: as condições vêm no orçamento |

### Como “não sei” funciona

- Nas perguntas de múltipla escolha nada vem marcado, e o visitante precisa escolher uma opção, inclusive “Não sei”. A resposta é sempre uma decisão consciente de quem conhece a casa.
- Os campos numéricos opcionais em branco valem como “não sei”.
- “Não sei” não vai para a API. Campo ausente faz o backend usar o valor típico, e o pedido sem nenhuma resposta opcional continua válido.

### Um consumo só

O “Consumo da última conta” serve a três usos: é o consumo do cálculo, é o kWh usado com o valor da conta para chegar à tarifa que o cliente paga e é o primeiro dos 12 meses do histórico. Quem preenche os 12 meses tem o cálculo feito pela média deles, e o campo continua servindo à tarifa da conta.

Sem o histórico, o consumo de um mês é tratado como média do ano. Se esse mês fugir do normal, a estimativa fica deslocada, e o histórico corrige isso.

### Os 12 meses na ordem da conta

A conta de luz mostra o histórico do mês dela para trás, e não de janeiro a dezembro. O formulário segue essa ordem:

1. Junto do valor da conta, o cliente responde, se quiser, “De que mês é essa conta?” (`MesDaConta`). As opções são o mês atual e os 12 anteriores, no horário de São Paulo, que é o prazo aceito pela API. Ao abrir “Tenho o consumo dos últimos 12 meses” sem o mês, o bloco pede para escolhê-lo acima.
2. Com o mês escolhido, o bloco mostra 12 campos: o mês da conta e os 11 anteriores, com o nome e o ano de cada um (por exemplo, “Outubro de 2026 (mês da conta)”, “Setembro de 2026”…).
3. O primeiro campo é o próprio consumo da conta: mostra o valor já informado acima, e mudar um muda o outro. O cliente não digita o mesmo número duas vezes.

A API recebe a lista nessa mesma ordem, com o mês junto: `historicoDeConsumo: { mesMaisRecente: 'AAAA-MM', kwh: [12 números] }`, em que `kwh[0]` é o mês da conta. É o backend que converte para janeiro a dezembro antes do cálculo. Como o mês vai no pedido, abrir o formulário num mês e enviar no seguinte não desloca os valores.

O mês da conta também ajuda a achar a tarifa: a conta traz a bandeira daquele mês, que o backend separa antes de calcular os impostos da conta. Por isso, com o valor da conta preenchido, o mês vai como `conta.mesReferencia`, com ou sem histórico. Sem o mês, o backend usa a média de 12 meses, uma aproximação.

Sem o valor da conta e sem nenhum mês anterior preenchido, o mês não vai para a API. Voltar o mês para “Não sei” é desistir do histórico: os 11 meses anteriores são apagados junto com os campos, para nenhum valor escondido impedir o envio (`SEM_HISTORICO`). Pelo mesmo motivo, se o cliente revisar as respostas depois que o mês da conta saiu do prazo, o mês e os 11 meses voltam vazios (`descartarHistoricoForaDoPrazo`).

Na área restrita, as respostas mostram o histórico como foi gravado, do mês da conta para trás.

## Precisão e orçamento sem compromisso

A precisão vem do que o cliente conta sobre a casa, e a tela diz isso de forma simples, sem detalhes técnicos:

- **Na apresentação do formulário:** “Quanto mais você informar, mais preciso fica o resultado.”
- **No resultado, logo abaixo da economia:** o bloco “Uma simulação, não um orçamento”. Se alguma informação da casa ficou sem resposta (valor da conta, consumo de 12 meses, horário de consumo ou sol no telhado; ver `faltamDadosDaCasa`, em `dadosDaSimulacao.ts`), ele diz que quanto menos informações, menor a precisão. Em qualquer caso, lembra que o resultado é uma simulação e convida a pedir um orçamento sem compromisso, que leva ao formulário do pedido. O botão “Revisar minhas respostas” volta ao formulário preenchido.

O visitante não vê premissas técnicas nem a origem de cada uma: a API não as envia na resposta dele. A equipe as vê no detalhe da simulação e no orçamento.

## Conferência dos campos

`conferirDados`, em `dadosDaSimulacao.ts`, aplica as mesmas regras do backend, que valida de novo:

| Campo | Regra |
| --- | --- |
| CEP | 8 números, com cidade encontrada e distribuidora com tarifa |
| Distribuidora | Obrigatória quando há mais de uma opção |
| Consumo | De 1 a 20.000 kWh. Com os 12 meses e sem o valor da conta, o mês da conta pode ser 0: a média dos 12 vira o consumo, e `consumoMedioKwh` não vai |
| Valor da conta | De R$ 1 a R$ 1.000.000. Obrigatório se a iluminação pública for informada. Com ele, o consumo da conta precisa de pelo menos 1 kWh |
| Iluminação pública | De R$ 0 a R$ 10.000, e menos que o valor da conta |
| 12 meses | Com algum mês anterior preenchido: mês da conta escolhido e os 11 preenchidos; cada um de 0 a 20.000 kWh; média de pelo menos 1 kWh |
| Aumento previsto | De 0 a 5.000 kWh por mês |
| Área | De 1 a 10.000 m² |
| Data do pedido de ligação | Obrigatória quando o visitante diz que já tem solar (uma data aproximada serve), para o pedido não perder `solarExistente` e o aviso de ampliação. Não pode estar no futuro |

O CEP é consultado assim que tem 8 números e o resultado aparece logo abaixo do campo. Assim o visitante não preenche tudo para só no fim descobrir um CEP inválido ou uma região sem tarifa.

Ao clicar em “Ver minha economia” com pendências, a tela leva ao primeiro campo com problema. A partir daí a conferência acompanha a digitação, e cada aviso some assim que a resposta chega.

## Estado entre as telas

O resultado e as respostas viajam no estado do histórico do navegador (`EstadoDoResultado`), sem banco e sem armazenamento local:

```ts
interface EstadoDoResultado {
  simulacao?: Simulacao;      // a resposta da API
  dados?: DadosDaSimulacao;   // o que foi digitado
}
```

Ao calcular, a tela faz duas navegações: grava o estado na entrada atual de `/simulador` e abre `/simulador/resultado` com o mesmo estado. Com isso:

| Ação | Comportamento |
| --- | --- |
| Botão voltar do navegador | Formulário com as respostas |
| Recarregar o resultado | Mantém o resultado |
| “Revisar minhas respostas” | Formulário preenchido, com o link “Voltar ao resultado sem mudar nada” |
| “Simulador” no menu | Recomeça do zero |
| Abrir `/simulador/resultado` por link direto | Sem estado, redireciona para `/simulador` |

Os botões que levam a outra parte da mesma tela, como “Quero minha proposta sem compromisso” e “Ver os números”, usam `LinkParaSecao`: uma âncora comum criaria uma entrada no histórico sem o estado, e o resultado se perderia ([Convenções](convencoes.md#peças-reutilizáveis)).

## Tela de resultado

De cima para baixo:

1. **Destaque:** a economia por mês em número grande, a economia no primeiro ano e em 25 anos, o botão para pedir a proposta e a comparação da conta com e sem solar, com uma nota sobre o que fica na conta e sobre a bandeira tarifária. A distribuidora do topo vem de `local.distribuidora`, a usada no cálculo, e aparece também na regra antiga (GD I), em que `fioB` vem `null`.
2. **Uma simulação, não um orçamento:** o aviso sobre a precisão, o convite ao orçamento sem compromisso e o botão para revisar as respostas.
3. **Números principais:** alertas, sistema indicado (número de módulos; modelo e inversor ficam para o orçamento), investimento estimado (soma do kit padrão com a margem; o valor final e as condições de pagamento ficam para o orçamento), retorno e economia em 25 anos. Quando se aplica, a cobertura do consumo.
4. **Retorno em 25 anos:** gráfico do saldo acumulado, com tabela ano a ano.
5. **Consumo × geração:** gráfico do primeiro ano, com tabela mês a mês.
6. **Fio B e pedido de proposta:** a explicação do Fio B da região, o código curto da simulação e o formulário do pedido.

### O que o visitante recebe

A resposta pública de `POST /simulacoes` é um resumo: economia, retorno, investimento estimado, os 12 meses do primeiro ano, o saldo de cada ano, o Fio B, a bandeira e os alertas. Premissas, tarifas, tributos, VPL, TIR, retorno com desconto, módulo, inversor, geração anual e a composição do investimento (os itens do kit padrão) ficam só no resultado completo, que a equipe abre no detalhe da simulação.

### Sem parcela de financiamento

O resultado não mostra parcela, e a API deixou de mandá-la. A parcela pelo prazo máximo, com juros, leva o total muito acima do investimento estimado (120 parcelas podem somar várias vezes o valor do sistema) e afasta o cliente antes da conversa. A pergunta “Como prefere pagar?” continua, como informação para a equipe, e as condições de pagamento vêm no orçamento, montadas a partir das formas ativas em Configurações.

### Fio B

O bloco do Fio B (`ExplicacaoDoFioB`) aparece no fim do resultado, no detalhe da simulação e no orçamento:

| `fioB` | O que a tela mostra |
| --- | --- |
| Com `valorPublicado: true` | A explicação da Lei 14.300, o percentual do ano da ligação, a transição até 2028 (de 2029 em diante, 100%, à espera da regra da ANEEL) e os dois valores da região, médias do primeiro ano inteiro, que pode cruzar dois anos civis: a cobrança por kWh compensado e a média mensal no primeiro ano |
| Com `valorPublicado: false` | A explicação, o percentual e a transição, sem os valores, que chegam `null` |
| `null` | Só em cálculos gravados pela regra antiga (GD I), no detalhe da simulação e em orçamentos antigos: uma linha dizendo que o cálculo seguiu a regra antiga, sem Fio B |

A explicação é sempre a mesma: quem gera paga parte do uso da rede sobre a energia compensada, o percentual sobe até 2028 (de 2029 em diante, o cálculo usa 100% até a ANEEL definir a regra), e a economia calculada já desconta essa cobrança. O resultado público sempre recebe o bloco, porque o sistema simulado entra na regra atual mesmo para quem já tem solar (Lei 14.300, art. 26): a potência acrescentada sai da regra antiga. Um resultado do histórico do navegador com `fioB` nulo, de uma versão anterior do site, volta ao formulário para ser simulado de novo.

Um resultado guardado no histórico antes de o Fio B existir na resposta não é exibido: a tela volta ao formulário com as respostas, para o cliente simular de novo. Sem a bandeira, que veio depois, o resultado aparece normalmente, só sem a frase dela.

### Bandeira tarifária

A bandeira é um adicional por kWh que a ANEEL aciona nos meses em que gerar energia fica mais caro. O cálculo usa a média dos últimos 12 meses em todos os anos.

**No resultado público**, a bandeira pesa bem menos que o Fio B e cabe numa frase, na nota da comparação das contas (`textoDaBandeira`). Por exemplo: “As contas já consideram a bandeira tarifária média dos últimos 12 meses: cerca de R$ 4,70 por mês na conta sem solar.” A frase não aparece com `bandeira: null`, quando não há histórico de bandeiras importado (o cálculo considera a verde, e a equipe vê o alerta `BANDEIRAS_DESATUALIZADAS`), nem quando os 12 meses foram verdes e a média é zero.

**No detalhe da simulação e no orçamento**, o bloco `ExplicacaoDaBandeira` mostra:

- a explicação, em uma frase;
- a bandeira de cada mês, do mais antigo ao mais recente, em barras com a cor oficial e o mês abaixo (o nome da bandeira vai junto para leitores de tela);
- quantos meses de cada bandeira, em texto, para não depender da cor;
- a média por kWh, com impostos, e quanto ela soma por mês na conta sem solar (`mediaMensalSemSolar`). O texto não diz “hoje”, porque o orçamento enviado fica congelado na data do cálculo. Se todos os meses foram verdes, uma frase diz que a bandeira não somou nada.

Com `bandeira: null`, o bloco não aparece.

### Aumento previsto

O aumento é somado ao consumo em todos os meses do cálculo. A economia e as contas passam a considerar o consumo futuro, e a economia pode até ficar maior que a conta atual do cliente. A tela deixa isso claro:

- a comparação troca “Hoje” por “Sem solar, com o aumento previsto”, e uma nota avisa que a conta de hoje é menor;
- o gráfico mostra a soma por extenso (por exemplo, “251 kWh de hoje + 150 kWh = 401 kWh por mês”) e renomeia a série.

### Telhado e cobertura

Um telhado menos favorável não reduz a geração: o backend aumenta o número de módulos para manter a geração, e o investimento e o retorno pioram. A geração só cai quando a área informada limita os módulos.

Quando a área ou o mínimo da ligação seguram o sistema, `coberturaAlcancada` fica abaixo de 1. A tela mostra o percentual coberto, e o alerta correspondente explica o motivo. O sistema é dimensionado pelo que a conta consegue compensar: no trifásico de consumo baixo, a taxa mínima já cobre parte do consumo, e gerar essa parte só viraria crédito vencido.

### Alertas

A API já devolve só os alertas que interessam ao cliente, e a tela mostra todos os que chegam:

| Código | Situação |
| --- | --- |
| `CONSUMO_ABAIXO_DO_MINIMO` | Consumo médio no mínimo da ligação ou abaixo dele |
| `LIMITADO_PELO_MINIMO` | O mínimo da ligação reduziu o sistema, e a cobertura ficou abaixo de 100% |
| `TIR_NAO_CALCULAVEL` | O investimento não se paga em 25 anos |
| `CONTA_FORA_DO_ESPERADO` | Os valores da conta foram ignorados por parecerem errados |
| `AREA_INSUFICIENTE` | A área não comporta os módulos necessários |
| `VISITA_TECNICA_RECOMENDADA` | Menos de 4 horas de sol direto |
| `AUMENTO_DE_CONSUMO_PREVISTO` | O sistema considera o aumento futuro informado e avisa sobre a comprovação de carga |
| `ACIMA_DA_MICROGERACAO` | Sistema acima de 75 kW (minigeração; resultado vale apenas como referência) |
| `AMPLIACAO_NA_REGRA_ATUAL` | Quem já tem solar entra na regra atual (Fio B) na potência nova |

Os de inversor, os de créditos vencidos (a sobra vem de arredondar para o módulo inteiro de cima), os de dados de referência (tarifa vencida, Fio B da vigência anterior, bandeiras desatualizadas) e o `PREMISSAS_ESTIMADAS` ficam para a equipe, no detalhe da simulação e no orçamento. Para o visitante, o bloco “Uma simulação, não um orçamento” já trata da precisão.

### Contas feitas na tela

O cálculo é do backend. Na tela há apenas contas de exibição, feitas sobre valores já calculados, que não são gravadas nem enviadas de volta:

| Função | O que faz |
| --- | --- |
| `compararContas` (`ResultadoSimulacao.tsx`) | Média das 12 contas com e sem solar e o percentual de redução |
| `aumentoPrevistoKwh` (`BlocosDoResultado.tsx`) | Diferença entre o consumo médio dos meses e o consumo informado. A resposta da API não repete o aumento |

## Pedido de proposta

O formulário fica no fim do resultado e cria o cliente ligado àquela simulação. Cada simulação aceita um pedido.

| Campo | Obrigatório |
| --- | --- |
| Nome, e-mail e telefone com DDD | Sim |
| Aceite do uso dos dados | Sim |
| Endereço da instalação (rua, número, complemento, bairro) | Não. Se houver qualquer parte, a rua é exigida |
| Meio e melhor horário de contato | Não |
| Autorização para uso sem identificação na melhoria do simulador | Não |

Cidade e UF vêm do CEP e não são perguntadas de novo.

## Privacidade

- A simulação é gravada sem nome nem contato. O vínculo com uma pessoa só existe depois do pedido de proposta.
- Simulações sem pedido de proposta são excluídas periodicamente pela gestão, num prazo que ela define.
- O pedido de exclusão do titular apaga de vez o cadastro, as simulações e os orçamentos.
- O endereço fica só no cadastro do cliente, nunca na simulação.
- A autorização para melhorar o simulador é separada do aceite do pedido e não impede o pedido.
- O formulário de contato do site não grava dados: monta a mensagem e abre o WhatsApp.

Se um dado novo for coletado, atualize o texto e a data em `src/pages/publico/Privacidade.tsx`.

## Como acrescentar uma pergunta

1. Confirme que a API aceita o campo e inclua-o em `PedidoDeSimulacao` (`services/api.ts`).
2. Em `dadosDaSimulacao.ts`, acrescente o campo a `DadosDaSimulacao` e a `DADOS_VAZIOS`, a conferência e a montagem em `montarPedido`.
3. Coloque a pergunta na parte que faz sentido em `SecoesDoFormulario.tsx`, sem repetir dados já pedidos. Se for múltipla escolha, use `comNaoSei` e guarde os rótulos em `dados/perguntasDoSimulador.ts`.
4. Mostre a resposta à equipe em `src/components/admin/RespostasDoCliente.tsx`.
5. Atualize a Privacidade, a tabela de perguntas e o [roteiro de testes](testes-manuais.md).
