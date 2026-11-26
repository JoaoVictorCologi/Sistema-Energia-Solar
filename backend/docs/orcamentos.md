# Orçamentos

A simulação pública é uma estimativa. O orçamento é o documento que a equipe revisa e passa ao cliente: parte de uma simulação com pedido de proposta, monta a lista de itens a partir de um kit do cadastro e pode receber descontos, acréscimos e condições de pagamento. Na API e no banco, o orçamento se chama `proposta`.

As rotas estão em [api.md](api.md#orçamentos). O código fica em `services/propostasService.ts` (regras), `services/orcamentoCalculo.ts` (cálculo) e `repositories/propostasRepository.ts` (gravação em transação).

## Ciclo de vida

```mermaid
stateDiagram-v2
    [*] --> rascunho: criar, nova versão ou duplicar
    rascunho --> [*]: excluir
    rascunho --> enviada: enviar (congela)
    enviada --> aceita
    enviada --> recusada
    aceita --> enviada
    recusada --> enviada
    aceita --> recusada
    recusada --> aceita
```

| Status | Significado |
| --- | --- |
| `rascunho` | Em edição. É recalculado a cada alteração e pode ser excluído |
| `enviada` | Congelada. Nada muda além do status |
| `aceita` | O cliente aceitou. Entra em `valorAceitoNoMes` no painel |
| `recusada` | O cliente recusou |

Fora do rascunho, um orçamento só sai do banco junto com o cliente, quando o titular dos dados pede a exclusão ([segurança](seguranca.md#pedidos-do-titular)).

**Vencida não é um status:** é `enviada` com `valida_ate` no passado, e a API devolve `vencida: true`. Assim, não é preciso um job para mudar a situação na virada do dia.

**Fora da validade, nada passa a `aceita`** (`409 PROPOSTA_VENCIDA`), venha o orçamento de `enviada` ou de `recusada`, porque os preços podem ter mudado: o caminho é recusar ou refazer em nova versão. Fora isso, a API aceita trocar entre `enviada`, `aceita` e `recusada`, para corrigir um registro feito por engano. Um aceite dado dentro do prazo continua valendo depois do vencimento.

**O envio não dispara e-mail:** ele registra e congela o orçamento. A entrega ao cliente é feita pela equipe.

## Lista de itens

O orçamento é uma lista de produtos do cadastro: módulos, inversores, materiais, serviços e mão de obra. A lista nasce de um **kit** ([kits](api.md#kits)), o informado na criação ou o padrão, e depois a equipe edita à vontade.

| Origem | Quantidade |
| --- | --- |
| `kit` | Sai da regra do kit a cada cálculo e acompanha o sistema. O inversor é a exceção: veja abaixo |
| `manual` | A informada pela equipe. Não muda com o sistema |

Regras do kit:

```
módulo        = número de módulos do dimensionamento, como se fosse o único módulo da lista
inversor      = 1 do escolhido pelo dimensionamento, entre os do kit, ao montar a lista
demais itens  = fator × base (por projeto, por módulo, por kWp ou por inversor)
```

O inversor é escolhido uma vez, quando a lista nasce do kit, e depois não muda sozinho: se a quantidade de módulos ou a revisão mudar o sistema, o aviso `RAZAO_CC_CA_FORA_DA_FAIXA` indica que é hora de trocá-lo (alterar o item) ou de voltar ao kit. Trocar de produto sem aviso tiraria da equipe uma escolha que é dela.

As bases contam os módulos, o kWp e os inversores da lista inteira. A quantidade sobe para o múltiplo de venda do produto; sem ele, para o inteiro, ou para 2 casas quando o produto é fracionável (metro, kWp).

### Edição

| Ação | Efeito |
| --- | --- |
| Incluir item | Entra como `manual`, com a quantidade informada. Um produto aparece uma vez só (`409 ITEM_DUPLICADO`) |
| Alterar item | Nova quantidade, outro produto ou os dois. O item passa a `manual`; sem quantidade nova, fica a que ele tinha |
| Remover item | Sai da lista |
| Voltar ao kit | Descarta as edições e refaz a lista pelo kit do orçamento |
| Trocar o kit | Refaz a lista pelo novo kit |

- Qualquer produto ativo entra. Produto inativo, ainda que já esteja na lista, impede o cálculo até ser trocado ou retirado (`400 EQUIPAMENTO_INVALIDO`).
- Quantidade com fração só em produto fracionável. Módulo e inversor vão sempre em quantidade inteira.
- A lista precisa de ao menos um módulo e um inversor (`409 ITEM_OBRIGATORIO`).
- Para fixar a quantidade de módulos, altere o item do módulo: ele vira manual e deixa de seguir o dimensionamento e o limite de área.

### O sistema da lista

O motor simula o que a lista descreve:

| Grandeza | Conta |
| --- | --- |
| kWp instalado | Soma da potência de todos os módulos |
| Módulo para o motor | Potência média e degradação ponderada pela potência, quando há mais de um modelo |
| Inversor | Soma da potência dos inversores, para a razão CC/CA e o ceifamento |
| Troca do inversor | Soma do custo dos inversores da lista |

### Avisos

A lista não tem trava além do módulo e do inversor obrigatórios. O que pede atenção vira alerta, e o orçamento segue:

| Código | Quando |
| --- | --- |
| `MODULOS_DIFERENTES` | Mais de um modelo de módulo |
| `RAZAO_CC_CA_FORA_DA_FAIXA` | Razão CC/CA abaixo de 1,00 ou acima de 1,40: módulos demais ou de menos para os inversores |
| `GERACAO_ACIMA_DO_CONSUMO` | Geração do primeiro ano acima de 120% do que a conta consegue compensar ([parâmetro](parametros.md#parametrosjson)) |
| `GERACAO_ABAIXO_DO_CONSUMO` | Geração do primeiro ano abaixo de 80% do que a conta consegue compensar. No trifásico de consumo baixo, isso é menos que o consumo, de propósito ([dimensionamento](motor-de-calculo.md#2-dimensionamento)) |
| `ACIMA_DA_MICROGERACAO` | Inversores da lista somam mais de 75 kW, ou os módulos mais de 105 kWp: acima do limite da microgeração |

Os demais alertas do motor e da simulação, como `CEIFAMENTO` e `CREDITOS_VENCIDOS`, também aparecem.

## Preço

```
subtotal   = Σ (preço do produto × quantidade)
calculado  = subtotal × (1 + margem)
valor final (investimento) = calculado + acréscimos − descontos
```

A mão de obra é um produto como os outros: o preço vale por unidade dela (kWp, projeto…), e o kit define a quantidade. Preços e configuração são os do dia, sempre no backend.

**Exemplo ilustrativo:** 6 módulos de R$ 800 (3,3 kWp), inversor de R$ 3.000, mão de obra de R$ 700 por kWp, 2 ganchos por módulo a R$ 15, 20 m de cabo a R$ 6 e margem de 20%.

| Item | Conta | Valor |
| --- | --- | --- |
| Módulos | 6 × 800 | R$ 4.800,00 |
| Inversor | 1 × 3.000 | R$ 3.000,00 |
| Mão de obra | 3,3 kWp × 700 | R$ 2.310,00 |
| Ganchos | 12 × 15 | R$ 180,00 |
| Cabo | 20 m × 6 | R$ 120,00 |
| Subtotal | | R$ 10.410,00 |
| Calculado | 10.410 × 1,20 | R$ 12.492,00 |
| Desconto de 5% | 12.492 × 0,05 | −R$ 624,60 |
| **Valor final** | | **R$ 11.867,40** |
| À vista com 5% de desconto da forma | 11.867,40 × 0,95 | R$ 11.274,03 |

O orçamento roda o motor com o valor final como investimento. Por isso, payback, VPL e TIR refletem o preço real.

### Documento do cliente

`documento` é o que o cliente vê: cada item com departamento, nome, unidade, quantidade e valor de venda, nunca o custo. A gestão escolhe como a mão de obra aparece ([configuração](parametros.md#configuração-comercial)):

| `maoDeObraNoOrcamento` | Mão de obra | Valor de cada item |
| --- | --- | --- |
| `item` | Aparece como item | O custo com a margem |
| `nos_itens` | Não aparece | O preço calculado rateado pelo custo dos itens visíveis: a mão de obra fica embutida neles |
| `no_total` | Não aparece | Nenhum (`mostraValores: false`): só as quantidades e o total |

Nos dois primeiros modos, os valores somam o preço calculado; os centavos do arredondamento vão para o item de maior valor. Os ajustes vêm depois, sobre o total. O valor final é o mesmo nos três modos. No exemplo:

| Item | `item` | `nos_itens` |
| --- | --- | --- |
| Módulos | R$ 5.760,00 | R$ 7.402,66 |
| Inversor | R$ 3.600,00 | R$ 4.626,67 |
| Mão de obra | R$ 2.772,00 | |
| Ganchos | R$ 216,00 | R$ 277,60 |
| Cabo | R$ 144,00 | R$ 185,07 |
| **Total** | **R$ 12.492,00** | **R$ 12.492,00** |

## Rascunho

Toda alteração roda numa transação que trava a proposta, recalcula tudo com a tarifa, os preços e a configuração do dia e grava o novo snapshot. Se o cálculo falhar, nada é gravado. Enquanto é rascunho, o preço de cada item é o do cadastro: mudar um preço muda o rascunho no próximo cálculo.

### Revisão de premissas

A equipe pode revisar premissas, sempre com **justificativa**:

| Campo | Faixa | Efeito |
| --- | --- | --- |
| `performanceRatio` | 0,70 a 0,85 | Substitui o PR padrão |
| `simultaneidade` | 0,10 a 0,70 | Substitui a do perfil |
| `telhado` | `horasDeSol`, `orientacao`, `inclinacao` | Tem prioridade sobre as respostas do cliente |

A `revisao` enviada substitui a anterior inteira. As premissas alteradas aparecem como `revisado` em `premissas.origem` e mudam o dimensionamento dos módulos que seguem o kit. Observações internas e troca de kit não exigem justificativa.

### Ajustes

Descontos e acréscimos, em reais (`modo: valor`) ou em fração do preço calculado (`modo: percentual`, em que 0.05 é 5%).

- Quando a soma dos descontos passa de `limiteDesconto`, ao menos um deles precisa de justificativa (`400 JUSTIFICATIVA_OBRIGATORIA`).
- Ajustes que deixariam o valor final em zero ou menos são recusados (`400 VALOR_FINAL_INVALIDO`).

### Condições de pagamento

A condição guarda uma **cópia da forma** (nome, tipo, taxa, desconto, entrada mínima): mudar a forma depois não altera o orçamento. A forma precisa estar ativa, e parcelas e carência ficam dentro dos limites dela.

| Tipo | Cálculo |
| --- | --- |
| À vista | Total = valor final × (1 − desconto) |
| Parcelado ou financiado | Parcela Price sobre (valor final − entrada), com carência de dias ÷ 30 meses; total = entrada + parcela × parcelas |

- Sem `entrada`, vale a mínima da forma, recalculada quando o valor final muda. A entrada precisa ficar entre a mínima e o valor final (`400 ENTRADA_INVALIDA`).
- `economiaMensalMenosParcela` compara a economia média do primeiro ano com a parcela: mostra se o sistema se paga mês a mês.
- Um novo ajuste refaz todas as condições já escolhidas.

## Envio

Exige ao menos uma condição de pagamento (`422 PROPOSTA_SEM_CONDICAO`). O envio recalcula uma última vez com os dados do dia e congela:

- a validade passa a contar da data do envio, por `validadeDias`;
- `PATCH`, itens, ajustes e condições passam a responder `409 PROPOSTA_CONGELADA`;
- reabrir só lê o snapshot, sem recalcular: mudanças posteriores em tarifa, preço ou configuração não afetam o que foi enviado.

## Snapshot

A coluna `snapshot` guarda tudo o que o orçamento mostra: cliente, itens com origem, regra, quantidade, preço e custo, o documento do cliente, preços, ajustes, condições, revisão, configuração usada, o resultado do cálculo e a entrada completa do motor. A entrada do motor (`entradaDoMotor`) serve à auditoria e não sai na API.

Os itens ficam também em `proposta_item`, com a regra de cada um, para o rascunho recalcular. Depois do envio, vale o snapshot: preço e regra do item ficam congelados nele.

`estimadoPeloSimulador` guarda o que a simulação pública mostrou ao cliente, para comparar com o valor final.

## Versões e cópias

| Ação | Quando | Resultado |
| --- | --- | --- |
| **Nova versão** | Orçamento fora de rascunho | Rascunho na versão seguinte, apontando para a raiz em `propostaRaizId`. Copia itens, ajustes, condições, revisão e observações, com os preços do dia. A anterior não muda |
| **Duplicar** | Qualquer orçamento | Outro orçamento, na versão 1, para comparar opções |

Cada família de versões tem no máximo um rascunho aberto (`409 RASCUNHO_JA_EXISTE`). Ao criar a cópia, é possível informar outro kit: a lista nasce dele, sem as edições da origem.

## Histórico

Cada ação grava uma linha em `proposta_evento`, com quem fez, o que fez e a justificativa, quando houver. Tipos: `criada`, `revisao`, `observacoes`, `kit_trocado`, `item_incluido`, `item_alterado`, `item_removido`, `voltou_ao_kit`, `ajuste_adicionado`, `ajuste_removido`, `condicao_adicionada`, `condicao_removida`, `enviada`, `nova_versao`, `duplicada` e `status`. O campo `usuario_id` fica vazio nos eventos criados pelo script de demonstração.

## Funil no painel

`GET /admin/painel` resume o trabalho da equipe: quantas simulações viraram pedido, quantos pedidos ainda não têm orçamento (`pedidosNovos`), orçamentos por status, vencidos e o valor aceito no mês.

O valor aceito soma os orçamentos em `aceita` cuja última atualização foi no mês corrente, no fuso de São Paulo.
