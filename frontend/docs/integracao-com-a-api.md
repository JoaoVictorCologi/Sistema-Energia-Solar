# Integração com a API

Todas as chamadas ficam em `src/services/api.ts`, junto com os tipos das respostas. As rotas do backend estão em `backend/src/routes/` e são a referência final do contrato.

## Como uma chamada funciona

A função interna `requisitar` envia a requisição para `/api` + caminho e trata a resposta:

| Situação | Resultado |
| --- | --- |
| Sucesso com corpo | Devolve o JSON |
| Status 204 | Devolve vazio |
| Status de erro | Lança `ErroDaApi` com `status`, `codigo`, a mensagem e `campos` |
| Sem conexão com o servidor | Lança `ErroDaApi` com status 0 e código `SEM_CONEXAO` |

## Formato de erro

O backend responde sempre neste formato:

```json
{ "error": { "code": "ENTRADA_INVALIDA", "message": "Dados inválidos. Confira os campos.", "fields": { "email": "E-mail inválido." } } }
```

`fields` aparece em erros de validação, com o caminho do campo como chave (`conta.valorReais`, `telhado.areaM2`, `revisao.performanceRatio`).

Nos formulários:

- havendo `campos`, a mensagem aparece junto do campo correspondente;
- sem `campos`, a mensagem aparece em um aviso geral (`mensagemGeral` em `src/hooks/useAcao.ts`);
- com `campos`, cada tela diz a `mensagemGeral` quais campos ela mostra (`mensagemGeral(erro, ['nome', 'email'])`); um nome cobre também os filhos (`revisao` cobre `revisao.simultaneidade`). As mensagens dos campos que a tela não tem vão para o aviso geral, para nenhum erro sumir: `fields.corpo` (nada mudou), `fields.ativa` (pai inativo), `fields.itens` (produto inativo na lista do orçamento, que trava qualquer recálculo). Uma lista de campos condicionais segue o que está na tela: a carência só conta quando a forma de pagamento a aceita;
- as chaves de erro usadas pela conferência da tela são os mesmos caminhos da API, então os dois erros aparecem no mesmo lugar.

Limites de requisição do backend chegam como erro 429 e a mensagem é mostrada ao usuário. Exemplos: login e troca de senha com 5 tentativas a cada 15 minutos, simulação e CEP com 30 por minuto, pedido de proposta com 5 por minuto.

## Sessão

O login grava um cookie `HttpOnly` chamado `sessao`, enviado pelo navegador automaticamente. O JavaScript nunca lê o token: o `AuthContext` guarda apenas os dados do usuário, consultados em `/api/auth/me`. Essa consulta responder 401 é o caso normal de quem não entrou, e `buscarUsuarioLogado` devolve `null`.

## Valores

- **Dinheiro, tarifa e energia** chegam como número no JSON, já arredondados pelo backend. A tela só formata, por `src/utils/formatar.ts`.
- **Frações:** percentuais trafegam como fração (`0.2` = 20%). `percentualParaFracao` e `fracaoParaCampo`, em `src/utils/numeros.ts`, convertem nos campos da tela.
- **Campos digitados** usam o formato brasileiro: `lerNumero('1.234,56')` devolve `1234.56`.
- **Quantidades** de itens chegam como número, com até 2 casas no produto fracionável (`formatarQuantidade` e `descreverQuantidade`, em `src/dados/cadastro.ts`). A unidade é texto livre (`un`, `m`, `kWp`) e aparece como veio.
- **Consumo de 12 meses:** vai na ordem da conta de luz, com o mês da conta: `historicoDeConsumo: { mesMaisRecente: 'AAAA-MM', kwh }`. O backend converte para janeiro a dezembro. Detalhes em [Simulador](simulador.md#os-12-meses-na-ordem-da-conta).
- **Meses** trafegam como `AAAA-MM` (`lerMes` e `escreverMes`, em `src/utils/meses.ts`), inclusive os da bandeira tarifária.
- **Valores nulos com sentido próprio:** `fioB: null` só aparece em cálculos gravados pela regra antiga (GD I), no detalhe da simulação e em orçamentos antigos: o resultado novo sempre traz o bloco, porque o sistema simulado entra na regra atual; `bandeira: null` é a falta de histórico de bandeiras, e o cálculo considera a verde. Nos dois casos, `null` é diferente de campo ausente, que só acontece em resultados gravados antes de o campo existir.
- **Datas sem hora** chegam como `AAAA-MM-DD` (`formatarData`).
- **Instantes** chegam em UTC e aparecem no horário de São Paulo (`formatarDataEHora`, `formatarDiaDoInstante`).

## Orçamentos antigos

O orçamento é lido de uma cópia gravada, sem recálculo. Orçamentos criados antes das regras de ajustes e condições reabrem como foram gravados, sem alguns campos. Por isso `itens`, `documento`, `precos.subtotal`, `ajustes`, `condicoes`, `estimadoPeloSimulador`, `configuracaoUsada`, `fioB`, `bandeira`, `premissas.origem`, `premissas.telhado` e `premissas.tarifaSemImpostos.adicionalBandeira` são opcionais no tipo `Proposta`, e as telas tratam a ausência: sem `documento`, o documento sai sem a lista de itens. O mesmo vale para o detalhe da simulação (`SimulacaoCompleta`), que também lê o resultado gravado: `fioB`, `bandeira`, `local.distribuidora`, `coberturaAlcancada` e `composicaoDoInvestimento` podem faltar nas simulações antigas.

## Resumo e resultado completo

A simulação tem dois formatos em `services/api.ts`:

| Tipo | Quem recebe | O que traz |
| --- | --- | --- |
| `Simulacao` | O visitante, em `POST /simulacoes` | O resumo: economia, retorno, investimento estimado, primeiro ano, saldo de cada ano, `fioB`, `bandeira` e os alertas que interessam a ele. Sem parcela de financiamento ([por quê](simulador.md#sem-parcela-de-financiamento)) |
| `ResultadoCompleto` | A equipe, no detalhe da simulação (`SimulacaoCompleta`) e no orçamento (`Proposta`) | Também premissas, tarifas, tributos, VPL, TIR, retorno com desconto, módulo, inversor, geração e fluxo de caixa de cada ano, e todos os alertas. No detalhe da simulação, ainda `composicaoDoInvestimento`: os itens do kit padrão, o custo, a margem e o investimento |

As peças de tela que usam campos do resultado completo, como `ListaDePremissas` e `descreverSistema`, são tipadas com `ResultadoCompleto` e não servem ao resumo público. No orçamento, `dimensionamento.potenciaModuloW` é `null` quando a lista tem mais de um modelo de módulo, e `inversorKw` é a soma dos inversores da lista.

## Itens e documento do orçamento

O orçamento traz a lista em dois formatos:

| Campo | Para quem | O que traz |
| --- | --- | --- |
| `itens` (`ItemDaProposta`) | A equipe, no editor | Produto, tipo, departamento, origem (`kit` ou `manual`), regra do kit (`base`, `fator`), quantidade, unidade, fracionável, custo unitário e custo |
| `documento` (`DocumentoDaProposta`) | O cliente, no documento impresso | Departamento, nome, unidade, quantidade e valor de venda. `valor` é `null` quando `mostraValores` é `false` (mão de obra “só no total”). Os valores somam `precos.calculado` |

`precos` traz `subtotal` (custo dos itens), `margem` (em reais), `calculado`, `ajustes` e `investimento` (o valor final). O documento nunca lê `itens` para mostrar valores: só conta os inversores, para descrever o sistema.

## Rotas usadas

### Públicas

| Função | Método e rota | Onde é usada |
| --- | --- | --- |
| `consultarCep` | `GET /cep/:cep` | Formulário do simulador |
| `simular` | `POST /simulacoes` | Formulário do simulador |
| `pedirProposta` | `POST /clientes` | Pedido de proposta |

### Sessão

| Função | Método e rota | Onde é usada |
| --- | --- | --- |
| `entrar` | `POST /auth/login` | Login |
| `sair` | `POST /auth/logout` | Botão Sair |
| `buscarUsuarioLogado` | `GET /auth/me` | `AuthContext` |
| `trocarMinhaSenha` | `POST /auth/senha` | Minha conta. Devolve 204 com um cookie novo; as outras sessões passam a receber `401 SESSAO_INVALIDA` |

### Atendimento (equipe)

| Função | Método e rota | Onde é usada |
| --- | --- | --- |
| `buscarPainel` | `GET /admin/painel` | Painel |
| `listarClientes` | `GET /admin/clientes` | Clientes |
| `buscarCliente` | `GET /admin/clientes/:id` | Detalhe do cliente |
| `listarSimulacoes` | `GET /admin/simulacoes` | Simulações |
| `buscarSimulacao` | `GET /admin/simulacoes/:codigo` | Detalhe da simulação: o resultado completo, as respostas e o cliente (ou `null`) |

### Dados do titular e retenção (gestão)

| Função | Método e rota | Onde é usada |
| --- | --- | --- |
| `exportarDadosDoCliente` | `GET /admin/clientes/:id/dados` | Detalhe do cliente. O JSON vira o arquivo `dados-do-cliente-<id>.json` no navegador |
| `excluirCliente` | `DELETE /admin/clientes/:id` | Detalhe do cliente. Exclui cadastro, simulações e orçamentos, sem volta |
| `preverLimpezaDeSimulacoes` | `GET /admin/simulacoes/limpeza?diasSemPedido=N` | Simulações. Prévia: `{ diasSemPedido, criadasAntesDe, quantidade }`, sem excluir nada |
| `limparSimulacoesSemPedido` | `POST /admin/simulacoes/limpeza` | Simulações. Exclui e devolve `{ excluidas }` |

### Orçamentos (equipe)

Toda alteração devolve o orçamento inteiro, já recalculado, e a tela substitui o que está mostrando.

| Função | Método e rota | Ação |
| --- | --- | --- |
| `gerarProposta` | `POST /admin/propostas` | Cria o rascunho. Envia só a simulação e o `kitId`, que fica de fora quando é o padrão. `404 KIT_NAO_ENCONTRADO` e `409 KIT_INCOMPLETO` aparecem no aviso |
| `listarPropostas` | `GET /admin/propostas` | Lista, com filtro de status |
| `buscarProposta` | `GET /admin/propostas/:id` | Abre o orçamento |
| `editarProposta` | `PATCH /admin/propostas/:id` | Revisão (com justificativa), observações e `kitId`, que refaz a lista pelo kit |
| `incluirItemNaProposta` | `POST /admin/propostas/:id/itens` | Inclui um produto com a quantidade, como manual. `409 ITEM_DUPLICADO` se já estiver na lista |
| `alterarItemDaProposta` | `PATCH /admin/propostas/:id/itens/:itemId` | Muda a quantidade ou troca o produto; o item passa a manual. Fração em produto não fracionável volta em `campos.quantidade` |
| `removerItemDaProposta` | `DELETE /admin/propostas/:id/itens/:itemId` | Retira o item. `409 ITEM_OBRIGATORIO` para o último módulo ou inversor |
| `voltarAoKit` | `POST /admin/propostas/:id/voltar-ao-kit` | Descarta as edições e refaz a lista pelo kit do orçamento |
| `excluirProposta` | `DELETE /admin/propostas/:id` | Exclui um rascunho |
| `adicionarAjuste` | `POST /admin/propostas/:id/ajustes` | Inclui desconto ou acréscimo |
| `removerAjuste` | `DELETE /admin/propostas/:id/ajustes/:itemId` | Remove o ajuste |
| `adicionarCondicao` | `POST /admin/propostas/:id/condicoes` | Inclui condição de pagamento |
| `removerCondicao` | `DELETE /admin/propostas/:id/condicoes/:itemId` | Remove a condição |
| `enviarProposta` | `POST /admin/propostas/:id/enviar` | Envia e congela |
| `mudarStatusDaProposta` | `PATCH /admin/propostas/:id/status` | Marca como enviada, aceita ou recusada |
| `criarNovaVersao` | `POST /admin/propostas/:id/nova-versao` | Cria a versão seguinte, em rascunho. Sem `kitId`, copia a lista; com ele, a lista nasce do kit |
| `duplicarProposta` | `POST /admin/propostas/:id/duplicar` | Cria outro orçamento a partir deste, com a mesma escolha de lista |

### Catálogo e configurações

A leitura é da equipe, porque o editor do orçamento precisa dela. A alteração é da gestão.

| Função | Método e rota | Onde é usada |
| --- | --- | --- |
| `listarProdutos` | `GET /admin/equipamentos` | Produtos, kits e itens do orçamento (incluir e trocar) |
| `cadastrarProduto` | `POST /admin/equipamentos` | Produtos |
| `alterarProduto` | `PATCH /admin/equipamentos/:id` | Produtos: só os campos que mudaram; `null` apaga um campo opcional |
| `buscarMercadologico` | `GET /admin/mercadologico` | Mercadológico, produtos e itens do orçamento (a árvore inteira) |
| `criarCategoria` | `POST /admin/mercadologico` | Mercadológico. Sem `paiId`, cria um departamento |
| `alterarCategoria` | `PATCH /admin/mercadologico/:id` | Mercadológico: nome e ativação |
| `listarKits` | `GET /admin/kits` | Kits e orçamento: criar, refazer a lista e copiar. O orçamento oferece só os ativos, o padrão primeiro |
| `buscarKit` | `GET /admin/kits/:id` | Detalhe do kit |
| `criarKit` | `POST /admin/kits` | Kits |
| `alterarKit` | `PATCH /admin/kits/:id` | Detalhe do kit: nome, descrição, ativação e `padrao: true` |
| `incluirItemNoKit` | `POST /admin/kits/:id/itens` | Detalhe do kit. Módulo e inversor vão sem `base` e `fator` |
| `alterarItemDoKit` | `PATCH /admin/kits/:id/itens/:itemId` | Detalhe do kit: regra do material, serviço ou mão de obra |
| `removerItemDoKit` | `DELETE /admin/kits/:id/itens/:itemId` | Detalhe do kit |
| `buscarConfiguracao` | `GET /admin/configuracoes-comerciais` | Configurações |
| `alterarConfiguracao` | `PATCH /admin/configuracoes-comerciais` | Configurações: margem, `maoDeObraNoOrcamento` (`item`, `nos_itens` ou `no_total`), validade e limite de desconto |
| `listarFormas` | `GET /admin/formas-pagamento` | Configurações e orçamentos |
| `cadastrarForma` | `POST /admin/formas-pagamento` | Configurações |
| `alterarForma` | `PATCH /admin/formas-pagamento/:id` | Configurações |

### Usuários (gestão) e importações (admin)

| Função | Método e rota | Onde é usada |
| --- | --- | --- |
| `listarUsuarios` | `GET /admin/usuarios` | Usuários |
| `cadastrarUsuario` | `POST /admin/usuarios` | Usuários |
| `alterarUsuario` | `PATCH /admin/usuarios/:id` | Usuários |
| `redefinirSenha` | `POST /admin/usuarios/:id/senha` | Usuários. Só na conta de outra pessoa: na própria, a API responde `409 REDEFINICAO_DA_PROPRIA_SENHA` |
| `excluirUsuario` | `DELETE /admin/usuarios/:id` | Usuários |
| `listarImportacoes` | `GET /admin/importacoes` | Importações. A tela mostra os tipos que a API devolve, então uma importação nova aparece sem mudança no frontend |
| `rodarImportacao` | `POST /admin/importacoes/:tipo` | Importações |

## Como acrescentar uma chamada

1. Declare em `services/api.ts` os tipos da resposta e a função, usando `requisitar`.
2. Em leitura de tela, use `useCarregar(() => minhaFuncao(), chave)`. A busca se repete quando a chave muda, e uma resposta atrasada de uma chave anterior é ignorada.
3. Em ação de botão ou formulário, use `useAcao`. `executar` devolve o resultado, ou `undefined` se falhar, e deixa o erro em `erro`.
4. Atualize a tabela acima.
