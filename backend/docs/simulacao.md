# Simulação

Como um pedido do visitante vira um resultado. A simulação funciona em qualquer município do Brasil, lê tarifa, irradiação e indicadores só do banco e nunca chama a ANEEL. A única consulta externa é o ViaCEP, e só quando o CEP não está em cache.

O resultado é uma estimativa: o valor final sai do [orçamento](orcamentos.md), revisado pela equipe.

## Etapas

Em `services/simulacaoService.ts`:

1. **CEP → município → distribuidora.** O backend confere a distribuidora escolhida.
2. **Referências:** tarifa vigente, Fio B, irradiação, IPCA em 12 meses, Selic e kit padrão completo (além da configuração comercial das migrations). Faltando qualquer dado de referência ou o kit padrão, responde `503 SIMULACAO_INDISPONIVEL`.
3. **Entrada do motor:** junta as referências, as respostas do cliente e os parâmetros.
4. **Cálculo:** `simular(entrada)` ([motor-de-calculo.md](motor-de-calculo.md)).
5. **Alertas e formatação:** soma os avisos sobre os dados usados e arredonda os números para a saída.
6. **Gravação:** guarda o pedido, a entrada do motor e o resultado em `simulacao`, e devolve o `codigo` público.

## Do CEP à distribuidora

1. O CEP é procurado em `cep_cache`. Se não estiver lá, o ViaCEP informa cidade, UF e código IBGE, e o par CEP e município vai para o cache. O endereço nunca é guardado no cache.
2. Só entram distribuidoras com tarifa vigente ou vencida há até 13 meses (390 dias). Isso tira do caminho as incorporadas, que não têm tarifa nova.
3. As opções do município dependem do vínculo importado da ANEEL:

| Situação | Opções | Comportamento |
| --- | --- | --- |
| Uma distribuidora ligada | Uma | Escolha automática, `escolhaNecessaria: false` |
| Várias ligadas (cooperativas, por exemplo) | Todas | O cliente escolhe; a de mais conjuntos no município vem com `sugerida: true` |
| Município sem vínculo na ANEEL | As da UF | O cliente escolhe; nenhuma sugerida |
| Nenhuma com tarifa, ou município fora do banco | Nenhuma | `atendido: false` e `422 REGIAO_NAO_ATENDIDA` ao simular |

Com mais de uma opção, `POST /simulacoes` exige `distribuidora` (`DISTRIBUIDORA_OBRIGATORIA`) e recusa um CNPJ fora da lista (`DISTRIBUIDORA_INVALIDA`). A tarifa segue a distribuidora escolhida e o ICMS segue a UF do município.

## Premissas de partida

| Item | De onde vem |
| --- | --- |
| Tarifa | A vigente hoje da distribuidora, por subgrupo e classe: B1 residencial, B2 rural, B3 demais |
| Fio B | O da vigência. Sem publicação, o último publicado, corrigido pela variação da TUSD, com o alerta `FIO_B_DA_VIGENCIA_ANTERIOR` |
| Irradiação | Atlas 2017, sede do município, plano inclinado igual à latitude |
| Reajuste anual | IPCA em 12 meses (série 13522) |
| Taxa de desconto | Selic meta (série 432) |
| Tributos | `tributos-por-uf.json`: na residência (B1), pela faixa do consumo médio; no rural (B2) e nos demais (B3), a alíquota geral do estado |
| Módulo e inversor | Do kit padrão: o módulo dele e o menor inversor, entre os do kit, com a razão CC/CA na faixa |
| Investimento | Soma do kit padrão para o sistema dimensionado, com a margem, marcado como estimado ([detalhes](#investimento-estimado)) |
| Conexão prevista | O mês seguinte ao da simulação, no fuso de São Paulo |
| Bandeira | Média do adicional dos últimos 12 meses até o mês atual ([detalhes](#bandeira-tarifária)) |

### Investimento estimado

O kit padrão é a lista do que normalmente vai numa instalação ([kits](api.md#kits)). O simulador o usa assim:

```
módulos       = número de módulos do dimensionamento
inversor      = o escolhido pelo dimensionamento, entre os do kit
demais itens  = fator × base (por projeto, por módulo, por kWp ou por inversor)
investimento  = Σ (preço × quantidade) × (1 + margem)
```

A quantidade sobe para o múltiplo de venda do produto; sem ele, para o inteiro, ou para 2 casas quando o produto é fracionável (metro, kWp).

- **Troca do inversor:** no ano 12, custa o preço do inversor escolhido.
- **Só para a equipe:** o resultado completo guarda a composição (`composicaoDoInvestimento`). O visitante vê só o valor, com o aviso de que o final vem na proposta.
- **Sem kit padrão completo:** sem módulo ou inversor ativo, a simulação responde `503 SIMULACAO_INDISPONIVEL`. A API impede que isso aconteça por um cadastro; depois do `npm run resetar-dados`, que apaga os kits, acontece até a gestão cadastrar um.
- **Kit inicial:** a migration cria um kit genérico, sem marca e com preços ilustrativos, calibrados para ficar perto de R$ 4.000 por kWp nos sistemas pequenos. Como o projeto e o inversor pesam mais neles, o preço por kWp cai com o tamanho: R$ 3.938 em 3,3 kWp e R$ 3.196 em 16,5 kWp. A gestão troca os produtos e os preços pelo painel.

O orçamento nasce do mesmo kit, ou de outro escolhido pela equipe, e vira uma lista editável ([orcamentos.md](orcamentos.md#lista-de-itens)).

## Respostas do cliente

Todas são opcionais: sem resposta, vale o valor típico e o resultado é o mesmo da simulação rápida. Cada resposta é tratada como não confiável: fora do esperado, é ignorada e o resultado avisa. As regras ficam em `services/refinamento.ts`.

| Campo | Valores | Efeito |
| --- | --- | --- |
| `conta` | `{ valorReais, consumoKwh, iluminacaoPublicaReais?, mesReferencia? }` | Substitui o ICMS do estado pela alíquota implícita na conta. O mês dela tira a bandeira certa antes dos tributos |
| `historicoDeConsumo` | `{ mesMaisRecente, kwh }`, do mês mais recente para trás, como na conta de luz | Consumo mês a mês; a média vira o consumo médio. O backend converte para janeiro a dezembro antes do motor, que junta o consumo de cada mês com o sol daquele mês |
| `perfilDeConsumo` | `noite`, `equilibrado`, `dia` | Define a simultaneidade |
| `telhado.horasDeSol` | `diaTodo`, `de6a8`, `de4a6`, `menosDe4` | Fator sobre a irradiação; `menosDe4` avisa `VISITA_TECNICA_RECOMENDADA` |
| `telhado.orientacao` | `norte`, `nordeste`, `noroeste`, `leste`, `oeste`, `sudeste`, `sudoeste`, `sul`, `plano` | Fator sobre a irradiação. Com `plano` aqui ou na inclinação, vale só o fator de telhado plano, uma vez |
| `telhado.inclinacao` | `plano`, `pouca`, `media`, `muita` | Fator sobre a irradiação |
| `telhado.tipo` | `ceramica`, `metalico`, `fibrocimento`, `laje`, `solo` | Só informativo, para quem orça |
| `telhado.areaM2` | 1 a 10.000 | Limita os módulos a área ÷ 2,8 m², com pelo menos 1 |
| `solarExistente` | `{ protocoloEm }` | Informativo para a equipe, com o alerta `AMPLIACAO_NA_REGRA_ATUAL`. O sistema simulado é novo e entra sempre na regra atual (GD II): pela Lei 14.300, art. 26, § 2º, III, a potência acrescentada depois de 07/01/2023 sai da regra antiga |
| `aumentoPrevistoKwh` | 0 a 5.000 | Soma a cada mês do consumo, e o resultado avisa ([abaixo](#aumento-de-consumo-previsto)) |
| `pagamentoPreferido` | `avista`, `parcelado`, `financiado` | Só informação para a equipe: fica gravada e não muda o cálculo |

Os valores dos fatores estão em [parametros.md](parametros.md#parametrosjson).

### Telhado

Os fatores de orientação, inclinação e horas de sol são multiplicados e aplicados à irradiação. O Atlas vale para um telhado voltado ao norte, inclinado na latitude e sem sombra, e os fatores corrigem esse caso ideal.

**Com um telhado pior, a geração se mantém e o sistema cresce:** o dimensionamento pede mais módulos para gerar o mesmo, o investimento sobe e o payback piora. A geração só cai quando a área limita os módulos. Nesse caso, `coberturaAlcancada` fica abaixo de 1 e o motor avisa `AREA_INSUFICIENTE`.

### Conta de luz

```
tarifa efetiva     = (valor − iluminação pública) ÷ máx(kWh, mínimo da ligação)
alíquota implícita = 1 − (TE + TUSD + bandeira da conta) ÷ tarifa efetiva
ICMS               = máx(0, alíquota implícita − PIS − COFINS)
```

Abaixo do mínimo da ligação, a distribuidora cobra o mínimo, então a conta se divide por ele. A alíquota implícita substitui o ICMS, e PIS e COFINS seguem na média. Numa conta isenta de ICMS, que traz só PIS e COFINS, a alíquota pode ficar um pouco abaixo da média deles: o ICMS fica em zero, nunca negativo. A conta traz a bandeira do mês dela, que sai antes de achar a alíquota: o mês da conta é o `conta.mesReferencia`, ou, sem ele, o `mesMaisRecente` do histórico de consumo. Sem nenhum dos dois, vale a média de 12 meses, e a tarifa projetada fica igual à tarifa efetiva da conta. Com o mês, a projeção troca a bandeira daquele mês pela média. A conta é ignorada, com o alerta `CONTA_FORA_DO_ESPERADO`, quando:

- a alíquota implícita fica fora de 3% a 45%. O mínimo de 3% aceita a conta isenta de ICMS;
- a tarifa efetiva fica mais de 30% longe da tarifa calculada;
- a tarifa efetiva não é positiva.

Isso pega digitação errada e contas com compensação de quem já tem solar.

### Aumento de consumo previsto

O aumento é somado a cada mês, e o sistema é dimensionado para o consumo futuro inteiro, sem trava. Não há limite oficial em percentual sobre o consumo: o limite regulatório é a potência disponibilizada para a unidade, e quem confere a nova carga é a distribuidora, no pedido de ligação.

Com aumento informado, o resultado avisa `AUMENTO_DE_CONSUMO_PREVISTO`, com o percentual sobre o consumo de hoje. A distribuidora pode pedir a comprovação da nova carga e, se o aumento não acontecer, a energia a mais vira crédito, que vence em 60 meses.

## Origem das premissas

`premissas.origem` diz de onde veio cada premissa, para a tela mostrar o que é medido e o que é estimado:

| Valor | Significado |
| --- | --- |
| `informado` | Veio do cliente |
| `estimado` | Valor típico ou oficial, sem resposta do cliente |
| `revisado` | Alterado pela equipe na revisão de um orçamento |

Campos: `performanceRatio`, `simultaneidade`, `tributos`, `telhado` e `consumoMensal`. `premissas.telhado.fator` é o produto dos fatores aplicados.

## Alertas

Além dos [alertas do motor](motor-de-calculo.md#alertas-do-motor), a simulação pode gerar:

| Código | Quando |
| --- | --- |
| `TARIFA_DESATUALIZADA` | A vigência da tarifa usada já venceu |
| `FIO_B_DA_VIGENCIA_ANTERIOR` | A ANEEL não publicou o Fio B da tarifa atual |
| `BANDEIRAS_DESATUALIZADAS` | Não há histórico de bandeiras (a estimativa considera a verde) ou a última importada é de dois meses atrás ou mais |
| `PREMISSAS_ESTIMADAS` | O cliente não informou a conta de luz, o consumo de cada mês, o horário de consumo ou o telhado: a mensagem lista o que ficou com valor típico |
| `CONTA_FORA_DO_ESPERADO` | A conta informada foi ignorada |
| `VISITA_TECNICA_RECOMENDADA` | Menos de 4 horas de sol direto |
| `AUMENTO_DE_CONSUMO_PREVISTO` | O cliente informou aumento de consumo: o sistema cobre o consumo futuro |
| `AMPLIACAO_NA_REGRA_ATUAL` | O cliente já tem solar: a potência nova entra na regra atual, e a equipe avalia o sistema existente |
| `LIMITADO_PELO_MINIMO` | O mínimo da ligação reduziu o sistema, que cobre menos de 100% do consumo: módulos a mais virariam créditos sem uso (gerado pelo motor; [motor](motor-de-calculo.md#2-dimensionamento)) |

A precisão vem dos dados da casa: quando o cliente informa tudo, `PREMISSAS_ESTIMADAS` não aparece. O performance ratio fica fora da lista porque é uma premissa técnica, que o cliente não informa; quem a revisa é a equipe, no orçamento.

Todos ficam no resultado completo. Na resposta ao visitante vão só os que interessam a ele: `CONSUMO_ABAIXO_DO_MINIMO`, `TIR_NAO_CALCULAVEL`, `CONTA_FORA_DO_ESPERADO`, `AREA_INSUFICIENTE`, `VISITA_TECNICA_RECOMENDADA`, `AUMENTO_DE_CONSUMO_PREVISTO`, `ACIMA_DA_MICROGERACAO`, `AMPLIACAO_NA_REGRA_ATUAL` e `LIMITADO_PELO_MINIMO`. Os de inversor, os de dados de referência, o `PREMISSAS_ESTIMADAS` e o `CREDITOS_VENCIDOS` ficam para a equipe. Créditos vencidos ficam fora porque o visitante não escolhe o tamanho do sistema: a sobra vem de arredondar para o módulo inteiro de cima.

## Resposta ao visitante

O visitante recebe só o que interessa a ele: economia, retorno, investimento estimado, os gráficos do primeiro ano e do retorno, o Fio B, a bandeira e os alertas acima ([formato](api.md#post-simulacoes)). Premissas, tarifas, tributos, VPL, TIR e alertas técnicos ficam no resultado completo, que a equipe abre em `GET /api/admin/simulacoes/:codigo`.

### Fio B na resposta

Pela Lei 14.300, quem gera energia paga uma parte do uso da rede, o Fio B, sobre a energia compensada. O percentual sobe a cada ano até 2028. De 2029 em diante, a regra ainda será definida pela ANEEL, e a simulação usa 100% do Fio B como referência. O bloco `fioB` mostra o percentual no ano do primeiro mês simulado e os dos anos seguintes.

Os valores da região só aparecem quando a ANEEL publicou o Fio B da tarifa vigente e essa tarifa não venceu (`valorPublicado: true`):

- `cobrancaPorKwhCompensado`: quanto cada kWh compensado paga de Fio B, com impostos, na média dos 12 primeiros meses. Eles podem cruzar dois anos civis: começando em dezembro de 2026, são 1 mês a 60% e 11 a 75%;
- `mediaMensalNoPrimeiroAno`: quanto o Fio B soma, em média, na conta de cada mês do primeiro ano. No mês em que a conta fica no custo de disponibilidade, cobra-se só ele (REN 1.000, art. 655-I), e o Fio B não entra. Por isso, no trifásico de consumo baixo, o valor é pequeno ou zero. A comparação com o mínimo é em centavos, porque a divisão que limita a compensação pode deixar a conta uma fração ínfima acima dele.

O `ano` e o `percentual` são os do mês da ligação; os valores em reais são do primeiro ano inteiro.

Sem o Fio B publicado, o cálculo usa o último valor corrigido pela TUSD, e a resposta só explica o percentual. Como o sistema simulado entra sempre na regra atual, o bloco vem também para quem já tem solar.

### Bandeira tarifária

A bandeira é um adicional por kWh que a ANEEL aciona a cada mês, quando gerar energia fica mais caro (pouca chuva, mais térmicas): verde (sem adicional), amarela, vermelha patamar 1, vermelha patamar 2 e, em 2021, escassez hídrica.

- **No cálculo:** a média do adicional dos últimos 12 meses até o mês atual soma à TE e à TUSD em todo o período simulado, com o reajuste anual. Um ano cobre meses de seca e de chuva; repetir por 25 anos a bandeira de um mês só exageraria ou esconderia o custo.
- **Na economia:** a bandeira pesa na conta sem solar e só na energia que ainda vem da rede na conta com solar, então a economia cresce um pouco nos anos de bandeira cara.
- **Sem histórico:** a média é zero, como na bandeira verde, o bloco vem `null` e a equipe vê o alerta `BANDEIRAS_DESATUALIZADAS`.

O bloco `bandeira` da resposta:

- `maisRecente`: o mês e a bandeira mais recentes importados;
- `ultimosMeses`: até 12 meses, do mais antigo ao mais recente, com o nome de cada bandeira (`verde`, `amarela`, `vermelha_p1`, `vermelha_p2`, `escassez_hidrica`);
- `adicionalMedioPorKwh`: a média, com impostos;
- `mediaMensalSemSolar`: quanto a média soma, por mês, na conta sem solar: média × consumo faturado, com o aumento previsto e, nos meses abaixo dele, o mínimo da ligação.

Em 11/2026, com 6 meses de amarela nos últimos 12, a média é R$ 0,009425/kWh sem impostos. Em Mococa, com 400 kWh, isso dá R$ 4,93 por mês na conta sem solar e R$ 59 a mais de economia no primeiro ano.

## O que fica gravado

Em `simulacao`:

- `codigo`: UUID público. O id sequencial nunca sai do backend.
- `cep`, `codigo_ibge`, `tarifa_id`, `irradiacao_id` e `versao_parametros`: o que foi usado.
- `entrada`: `{ pedido, motor }`, com o pedido do cliente e a entrada completa do motor, com os decimais em texto. O histórico de consumo fica no pedido como chegou, na ordem da conta, com o mês mais recente; a entrada do motor guarda a versão de janeiro a dezembro.
- `resultado`: o resultado completo, com premissas e alertas técnicos; a resposta ao visitante é um resumo dele.
- `cliente_id`: preenchido só pelo pedido de proposta.

O endereço do cliente nunca entra aqui: fica só no cadastro, em `cliente`.

## Pedido de proposta

`POST /clientes` trava a linha da simulação numa transação, cria o cliente com o CEP da simulação e liga os dois. Por isso, dois pedidos para a mesma simulação não criam dois clientes: o segundo recebe `409 PEDIDO_JA_ENVIADO`.

Cada pedido cria um cliente, e um pedido público nunca altera um cliente existente. O aceite do uso dos dados é obrigatório, e a autorização para calibração é um consentimento separado.
