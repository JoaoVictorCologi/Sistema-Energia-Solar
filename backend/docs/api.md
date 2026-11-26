# Referência da API

Base: `/api`. Em desenvolvimento, `http://localhost:3333/api`.

## Convenções

- **Formato:** JSON nos dois sentidos, com corpo de até 100 kB. Campos das respostas em `camelCase`.
- **Datas:** instantes em ISO 8601 (UTC). Datas de calendário em `AAAA-MM-DD`.
- **Números arredondados na saída:** reais com 2 casas, kWh com 1, tarifas com 6, frações com 4. Frações valem 0.2 para 20%.
- **Campos desconhecidos são recusados:** qualquer campo não declarado em body ou query devolve `400 ENTRADA_INVALIDA`. Isso também impede o site de enviar preços ou premissas.
- **Paginação:** `pagina` (padrão 1) e `porPagina` (padrão 20). Acima de 100 vira 100, sem erro. A resposta traz `pagina`, `porPagina` e `total`.

### Sessão

`POST /auth/login` grava o cookie `sessao`: JWT de 8 horas, `HttpOnly`, `SameSite=Lax` e `Secure` em produção. O site nunca lê o token; o navegador envia o cookie sozinho. Se site e API estiverem em origens diferentes, use `credentials: 'include'` no `fetch`.

### Níveis de acesso

| Nível | Quem | O que faz |
| --- | --- | --- |
| **Público** | Qualquer visitante | Simular e pedir proposta |
| **Logado** | Qualquer usuário com sessão | Consultar o próprio usuário e trocar a própria senha |
| **Equipe** | `admin`, `gestor`, `operador` | Painel, clientes, simulações e orçamentos; lê catálogo, configuração e formas de pagamento |
| **Gestão** | `admin`, `gestor` | Usuários, catálogo, configuração e formas de pagamento |
| **Admin** | `admin` | Importações de dados |

Detalhes em [seguranca.md](seguranca.md#papéis).

### Formato de erro

Toda resposta de erro tem o mesmo formato. `fields` só aparece em erro de validação e diz o campo e o motivo:

```json
{ "error": { "code": "ENTRADA_INVALIDA", "message": "Dados inválidos. Confira os campos.", "fields": { "email": "E-mail inválido." } } }
```

A [tabela completa de códigos](#códigos-de-erro) está no fim desta página.

## Saúde

| Método e rota | Acesso | Resposta |
| --- | --- | --- |
| `GET /health` | Público, sem limite | `200 { status: "ok", banco: "ok" }` ou `503 { status: "erro", banco: "erro" }` |

## Autenticação

| Método e rota | Acesso | Body | Resposta |
| --- | --- | --- | --- |
| `POST /auth/login` | Público, 5 tentativas a cada 15 min por IP | `{ email, senha }` | `200 { usuario: { id, nome, email, papel } }` e o cookie; `401 CREDENCIAIS_INVALIDAS` |
| `POST /auth/logout` | Público | — | `204` e apaga o cookie |
| `GET /auth/me` | Logado | — | `200 { usuario: { id, nome, email, papel } }`; `401` sem sessão válida |
| `POST /auth/senha` | Logado, 5 tentativas a cada 15 min por IP | `{ senhaAtual, novaSenha }` | `204` e um cookie novo; `400 SENHA_ATUAL_INCORRETA`; `400 ENTRADA_INVALIDA` (nova senha curta ou igual à atual); `401`; `429` |

E-mail errado e senha errada recebem a mesma resposta, de propósito.

Trocar a senha encerra todas as sessões abertas do usuário; quem trocou continua logado com o cookie novo da resposta.

## Simulador (público)

| Método e rota | Limite por IP | Body | Resposta |
| --- | --- | --- | --- |
| `GET /cep/:cep` | 30/min | — | `200` (abaixo); `400`; `404 CEP_NAO_ENCONTRADO`; `503 CEP_INDISPONIVEL` |
| `GET /formas-pagamento` | 30/min | — | `200 { formas: [{ nome, tipo }] }`: só as ativas e sem taxas |
| `POST /simulacoes` | 30/min | Abaixo | `201 { simulacao }`; `400` (inclui `DISTRIBUIDORA_OBRIGATORIA` e `DISTRIBUIDORA_INVALIDA`); `404 CEP_NAO_ENCONTRADO`; `422 REGIAO_NAO_ATENDIDA`; `503 CEP_INDISPONIVEL` ou `SIMULACAO_INDISPONIVEL` |
| `POST /clientes` | 5/min | Abaixo | `201 { mensagem }`, sem dados do cliente; `400`; `404 SIMULACAO_NAO_ENCONTRADA`; `409 PEDIDO_JA_ENVIADO` |

### `GET /cep/:cep`

```json
{
  "cep": "13730250", "cidade": "Mococa", "uf": "SP", "atendido": true,
  "distribuidoras": [{ "cnpj": "53859112000169", "sigla": "CPFL Santa Cruz", "sugerida": false }],
  "escolhaNecessaria": false
}
```

Como as opções são definidas está em [simulacao.md](simulacao.md#do-cep-à-distribuidora).

### `POST /simulacoes`

| Campo | Obrigatório | Formato |
| --- | --- | --- |
| `cep` | Sim | 8 números, com ou sem hífen |
| `tipoLigacao` | Sim | `monofasico`, `bifasico`, `trifasico` |
| `subgrupo` | Não, padrão `B1` | `B1` residencial, `B2` rural, `B3` demais |
| `consumoMedioKwh` | Sem `historicoDeConsumo`, sim | 1 a 20.000 |
| `distribuidora` | Com mais de uma opção no CEP, sim | CNPJ, 14 números |
| `conta` | Não | `{ valorReais (1 a 1.000.000), consumoKwh (1 a 100.000), iluminacaoPublicaReais? (0 a 10.000, menor que o valor), mesReferencia? ("AAAA-MM", o mês atual ou um dos 12 anteriores) }` |
| `historicoDeConsumo` | Não | `{ mesMaisRecente: "AAAA-MM", kwh: [12 números] }`, na ordem da conta de luz: `kwh[0]` é o `mesMaisRecente`, e cada posição seguinte é um mês mais antigo. Cada mês de 0 a 20.000, com média de pelo menos 1; o mês é o atual ou um dos 12 anteriores, no horário de São Paulo. A média substitui `consumoMedioKwh`. Erros em `historicoDeConsumo.kwh`, `historicoDeConsumo.kwh.<posição>` e `historicoDeConsumo.mesMaisRecente` |
| `perfilDeConsumo` | Não | `noite`, `equilibrado`, `dia` |
| `telhado` | Não | `{ horasDeSol?, orientacao?, inclinacao?, tipo?, areaM2? (1 a 10.000) }` |
| `solarExistente` | Não | `{ protocoloEm: "AAAA-MM-DD" }`, sem data futura |
| `aumentoPrevistoKwh` | Não | 0 a 5.000 |
| `pagamentoPreferido` | Não | `avista`, `parcelado`, `financiado` |

O efeito de cada resposta e os valores possíveis estão em [simulacao.md](simulacao.md#respostas-do-cliente).

A resposta traz só o que interessa ao cliente: economia, retorno, investimento estimado, o Fio B da região e a bandeira tarifária. A forma de pagamento preferida fica gravada para a equipe e não gera parcela. O resultado completo, com premissas, tarifas, indicadores financeiros e alertas técnicos, fica gravado e aparece para a equipe em `GET /admin/simulacoes/:codigo`.

```json
{ "simulacao": {
  "codigo": "a1f811c5-…", "local": { "cidade": "Mococa", "uf": "SP", "distribuidora": "CPFL Santa Cruz" },
  "pedido": { "tipoLigacao": "monofasico", "subgrupo": "B1", "consumoMedioKwh": 400 },
  "dimensionamento": { "numeroModulos": 6, "kwpInstalado": 3.3 },
  "investimentoEstimado": { "valor": 13200, "aviso": "Valor estimado; o valor final vem na proposta." },
  "coberturaAlcancada": 1.0337,
  "indicadores": { "economiaPrimeiroAno": 4227.39, "economiaMensalMedia": 352.28, "economiaTotal": 169836.47, "paybackSimplesAnos": 3.1 },
  "primeiroAno": [{ "anoCivil": 2026, "mes": 12, "consumoKwh": 400, "geracaoKwh": 419, "faturaSemSolar": 424.88,
                    "faturaComSolar": 58.7, "economia": 366.18 }, "… 12 meses"],
  "resumoAnual": [{ "ano": 1, "economia": 4227.39, "fluxoAcumulado": -9038.61 }, "… 25 anos"],
  "fioB": { "distribuidora": "CPFL Santa Cruz", "ano": 2026, "percentual": 0.6,
            "proximosAnos": [{ "ano": 2027, "percentual": 0.75 }, { "ano": 2028, "percentual": 0.9 }, { "ano": 2029, "percentual": 1 }],
            "valorPublicado": true, "cobrancaPorKwhCompensado": 0.263071, "mediaMensalNoPrimeiroAno": 72.6 },
  "bandeira": { "maisRecente": { "mes": "2026-11", "nome": "verde" },
                "ultimosMeses": [{ "mes": "2025-12", "nome": "amarela" }, "… até 12 meses, do mais antigo ao mais recente"],
                "adicionalMedioPorKwh": 0.01232, "mediaMensalSemSolar": 4.93 },
  "alertas": []
} }
```

- `primeiroAno` serve ao gráfico de consumo × geração e à conta antes e depois; `resumoAnual`, ao gráfico de retorno.
- `paybackSimplesAnos` pode ser `null`, quando o investimento não se paga no horizonte.
- `local.distribuidora`: a sigla da distribuidora usada no cálculo. Simulações gravadas antes de 23/11/2026 não têm o campo.
- `coberturaAlcancada`: geração do 1º ano ÷ consumo do ano.
- `fioB`: o percentual do Fio B no ano do primeiro mês simulado e os dos anos seguintes. Os valores da região (`cobrancaPorKwhCompensado`, com impostos, e `mediaMensalNoPrimeiroAno`), médias do primeiro ano inteiro, só vêm com `valorPublicado: true`, quando a ANEEL publicou o Fio B da tarifa vigente; senão, vêm `null`. O sistema simulado entra sempre na regra atual, então o bloco vem também para quem já tem solar ([detalhes](simulacao.md#fio-b-na-resposta)).
- `bandeira`: as bandeiras dos últimos 12 meses e a média do adicional, que o cálculo usa, com impostos e por mês na conta sem solar. É `null` sem histórico de bandeiras ([detalhes](simulacao.md#bandeira-tarifária)).
- `alertas`: só os que interessam ao cliente ([lista](simulacao.md#alertas)).

### `POST /clientes`

Pedido de proposta: cria o cliente e o liga à simulação. Cada simulação aceita um pedido só.

| Campo | Obrigatório | Formato |
| --- | --- | --- |
| `simulacao` | Sim | `codigo` devolvido por `POST /simulacoes` |
| `nome` | Sim | 2 a 120 caracteres |
| `email` | Sim | Guardado em minúsculas |
| `telefone` | Sim | Aceita máscara, precisa ter DDD (10 ou 11 números) |
| `aceite` | Sim | Precisa ser `true` (LGPD) |
| `endereco` | Não | `{ logradouro, numero?, complemento?, bairro? }` |
| `contatoPreferido` | Não | `whatsapp`, `telefone`, `email` |
| `melhorHorario` | Não | `manha`, `tarde`, `noite` |
| `autorizaUsoParaCalibracao` | Não | Booleano, separado do aceite: sem ele, o pedido segue normal |

## Painel, clientes e simulações

| Método e rota | Acesso | Entrada | Resposta |
| --- | --- | --- | --- |
| `GET /admin/painel` | Equipe | — | `200 { painel }` (abaixo) |
| `GET /admin/clientes` | Equipe | Query: `busca?` (nome ou e-mail), `pagina?`, `porPagina?` | `200 { clientes: [{ id, nome, email, telefone, criadoEm }], pagina, porPagina, total }`; `400` |
| `GET /admin/clientes/:id` | Equipe | — | `200 { cliente, simulacoes, propostas }` (abaixo); `400`; `404 CLIENTE_NAO_ENCONTRADO` |
| `GET /admin/clientes/:id/dados` | Gestão | — | `200` como arquivo `dados-do-cliente-<id>.json`: `{ exportadoEm, cliente, simulacoes, propostas: [{ id, versao, status, investimento, validaAte, criadoEm, observacoes, dadosDoCliente, itens: [{ nome, departamento, unidade, quantidade }], condicoes }] }`. `cliente` e `simulacoes` vêm no formato do detalhe; os orçamentos vêm todos, em todas as versões, sem a composição interna do preço ([detalhes](seguranca.md#pedidos-do-titular)); `404 CLIENTE_NAO_ENCONTRADO` |
| `DELETE /admin/clientes/:id` | Gestão | — | `204`: exclui o cliente com as simulações e os orçamentos dele, sem volta; `400`; `404 CLIENTE_NAO_ENCONTRADO` |
| `GET /admin/simulacoes` | Equipe | Query: `de?`, `ate?` (`AAAA-MM-DD`, dias de São Paulo), `cidade?` (trecho do nome), `comPedido?` (`true`, `false`), `pagina?`, `porPagina?` | `200 { simulacoes: [{ codigo, criadaEm, cidade, uf, distribuidora, tipoLigacao, consumoMedioKwh, kwpInstalado, investimentoEstimado, economiaMensalMedia, cliente: { id, nome } \| null }], pagina, porPagina, total }`; `400` |
| `GET /admin/simulacoes/:codigo` | Equipe | — | `200 { simulacao: { codigo, criadaEm, cliente: { id, nome } \| null, respostas, local, pedido, dimensionamento, investimentoEstimado, coberturaAlcancada, indicadores, primeiroAno, resumoAnual, premissas, fioB, bandeira, composicaoDoInvestimento, alertas } }`: o resultado completo, como foi gravado. `composicaoDoInvestimento`: `{ kit, itens: [{ equipamentoId, nome, unidade, quantidade, precoUnitario, valor }], subtotal, margem, investimento }`, ausente nas simulações anteriores a 24/11/2026. `premissas.vigenciaDaTarifa`: `{ inicio, fim }`, em `AAAA-MM-DD`; `fim` é `null` quando a ANEEL não publicou data de fim, e a tarifa vale até a próxima; `400`; `404 SIMULACAO_NAO_ENCONTRADA` |
| `GET /admin/simulacoes/limpeza` | Gestão | Query: `diasSemPedido` (30 a 3.650) | `200 { diasSemPedido, criadasAntesDe, quantidade }`: quantas simulações sem pedido, criadas antes do prazo, sairiam; nada é excluído; `400` |
| `POST /admin/simulacoes/limpeza` | Gestão | `{ diasSemPedido }` (30 a 3.650) | `200 { diasSemPedido, criadasAntesDe, excluidas }`: exclui as simulações sem pedido criadas antes do prazo, sem volta; `400` |

**Painel:**

```json
{ "painel": {
  "clientes": 8, "simulacoes": 12, "simulacoesComPedido": 8, "pedidosNovos": 2,
  "propostasPorStatus": { "rascunho": 1, "enviada": 4, "aceita": 2, "recusada": 1 },
  "propostasVencidas": 1, "valorAceitoNoMes": 25000,
  "ultimaImportacaoDeTarifas": { "status": "sucesso", "finalizadaEm": "2026-11-04T09:00:12.000Z" }
} }
```

`pedidosNovos` são os pedidos que ainda não viraram orçamento. `propostasPorStatus.enviada` inclui as vencidas. `ultimaImportacaoDeTarifas` pode ser `null`.

**Detalhe do cliente:**

- `cliente`: `{ id, nome, email, telefone, criadoEm, cep, aceiteEm, contatoPreferido, melhorHorario, autorizaUsoParaCalibracao, endereco: { logradouro, numero, complemento, bairro } | null }`
- `simulacoes`: `[{ codigo, criadaEm, cidade, distribuidora, tipoLigacao, consumoMedioKwh, kwpInstalado, investimentoEstimado, economiaMensalMedia, respostas }]`. `respostas` é o pedido como o cliente enviou.
- `propostas`: `[{ id, status, investimento, validaAte, vencida, criadoEm }]`

## Cadastro de produtos, mercadológico e kits

### Produtos

Qualquer produto ou serviço com preço. Na API e no banco, o produto se chama `equipamento`.

| Método e rota | Acesso | Entrada | Resposta |
| --- | --- | --- | --- |
| `GET /admin/equipamentos` | Equipe | Query: `tipo?`, `categoriaId?` | `200 { equipamentos: [produto] }` |
| `POST /admin/equipamentos` | Gestão | `{ tipo, categoriaId, nome?, codigo?, fabricante?, modelo?, unidade?, fracionavel?, multiploDeVenda?, potenciaW?, degradacaoAnual?, registroInmetro?, especificacoes?, preco }` | `201 { equipamento }`; `400`; `400 CATEGORIA_INVALIDA`; `409 EQUIPAMENTO_DUPLICADO` |
| `PATCH /admin/equipamentos/:id` | Gestão | `{ nome?, codigo?, categoriaId?, unidade?, fracionavel?, multiploDeVenda?, registroInmetro?, especificacoes?, preco?, ativo? }`, ao menos um | `200 { equipamento }`; `400`; `404 EQUIPAMENTO_NAO_ENCONTRADO`; `409 EQUIPAMENTO_DUPLICADO`; `409 KIT_PADRAO_INCOMPLETO` |

`produto`: `{ id, tipo, codigo, nome, categoriaId, fabricante, modelo, unidade, fracionavel, multiploDeVenda, potenciaW, degradacaoAnual, registroInmetro, especificacoes, preco, ativo }`.

| Campo | Regra |
| --- | --- |
| `tipo` | `modulo` e `inversor` entram no dimensionamento: fabricante, modelo e potência obrigatórios, sempre em quantidade inteira e sem múltiplo de venda. `material`, `servico` e `mao_de_obra` entram só no preço: nome obrigatório e sem potência. A mão de obra é um produto à parte, que o documento do cliente mostra ou embute conforme a configuração comercial |
| `categoriaId` | Categoria ativa do mercadológico, do segundo nível em diante e sem subcategorias |
| `nome` | Até 150 caracteres. Sem ele, módulo e inversor ficam com "fabricante modelo" |
| `codigo` | Código interno (SKU), opcional e único |
| `unidade` | Texto livre, até 20 caracteres (`un`, `m`, `rolo`, `kWp`…). Padrão: `un` |
| `fracionavel` | Aceita quantidade com 2 casas (metro, kWp). Padrão: `false`. Módulo e inversor nunca são fracionáveis |
| `multiploDeVenda` | A quantidade calculada no kit sobe para o múltiplo seguinte |
| `potenciaW`, `degradacaoAnual` | Módulo de 100 a 800 W; só módulo tem degradação (0,002 a 0,01) |
| `especificacoes` | Até 20 pares `{ nome, valor }` |
| `preco` | Custo, com até 2 casas. Preço novo vale a partir do próximo cálculo: o rascunho acompanha, e o orçamento enviado guarda o preço do envio |

Tipo, fabricante, modelo e potência não mudam depois do cadastro. O único módulo ou o último inversor ativo do kit padrão não é desativado (`409 KIT_PADRAO_INCOMPLETO`).

### Mercadológico

A classificação dos produtos em até três níveis: departamento › categoria › subcategoria. A migration traz uma proposta inicial, com 9 departamentos, que a gestão ajusta.

| Método e rota | Acesso | Body | Resposta |
| --- | --- | --- | --- |
| `GET /admin/mercadologico` | Equipe | — | `200 { categorias: [{ id, paiId, nivel, nome, ativa, subcategorias: [...] }] }`, em árvore |
| `POST /admin/mercadologico` | Gestão | `{ nome, paiId? }` | `201 { categoria }`. Sem pai, nasce um departamento; `400 CATEGORIA_INVALIDA` (quarto nível ou pai inativo); `404 CATEGORIA_NAO_ENCONTRADA`; `409 CATEGORIA_DUPLICADA`; `409 CATEGORIA_EM_USO` (o pai tem produtos) |
| `PATCH /admin/mercadologico/:id` | Gestão | `{ nome?, ativa? }` | `200 { categoria }`; `409 CATEGORIA_EM_USO` (desativar com subcategoria ou produto ativo); `409 CATEGORIA_DUPLICADA` |

### Kits

O conjunto de produtos de uma instalação e a regra de quantidade de cada um. O kit padrão é o que o simulador usa para o investimento estimado ([simulacao.md](simulacao.md#investimento-estimado)) e o ponto de partida do orçamento, quando nenhum outro é escolhido ([orcamentos.md](orcamentos.md#lista-de-itens)).

| Método e rota | Acesso | Body | Resposta |
| --- | --- | --- | --- |
| `GET /admin/kits` | Equipe | — | `200 { kits: [{ id, nome, descricao, padrao, ativo }] }` |
| `GET /admin/kits/:id` | Equipe | — | `200 { kit }` |
| `POST /admin/kits` | Gestão | `{ nome, descricao? }` | `201 { kit }`; `409 KIT_DUPLICADO` |
| `PATCH /admin/kits/:id` | Gestão | `{ nome?, descricao?, ativo?, padrao?: true }` | `200 { kit }`; `409 KIT_PADRAO_INCOMPLETO`; `409 KIT_DUPLICADO` |
| `POST /admin/kits/:id/itens` | Gestão | `{ equipamentoId, base?, fator? }` | `201 { kit }`; `400 EQUIPAMENTO_INVALIDO` (inativo); `404 EQUIPAMENTO_NAO_ENCONTRADO`; `409 ITEM_DUPLICADO` |
| `PATCH /admin/kits/:id/itens/:itemId` | Gestão | `{ base?, fator? }` | `200 { kit }`; `400` (item de dimensionamento); `404 ITEM_NAO_ENCONTRADO` |
| `DELETE /admin/kits/:id/itens/:itemId` | Gestão | — | `200 { kit }`; `404 ITEM_NAO_ENCONTRADO`; `409 KIT_PADRAO_INCOMPLETO` |

`kit`: `{ id, nome, descricao, padrao, ativo, completo, itens: [{ id, base, fator, equipamento: { id, tipo, codigo, nome, unidade, potenciaW, preco, ativo } }] }`. `completo` diz se o kit tem um módulo e um inversor ativos.

| Item | Regra |
| --- | --- |
| Módulo | Um só por kit. Entra sem `base` e `fator`: a quantidade vem do dimensionamento |
| Inversor | Vários, de potências diferentes: o dimensionamento escolhe um deles. Entra sem `base` e `fator` |
| Material, serviço e mão de obra | `base` obrigatória (`por_projeto`, `por_modulo`, `por_kwp`, `por_inversor`) e `fator` maior que zero. Quantidade = fator × base, arredondada para cima: no múltiplo de venda; sem ele, no inteiro, ou com 2 casas no produto fracionável |
| Kit padrão | Um só. Vira padrão o kit ativo e completo, e o anterior deixa de ser. Não se desativa nem perde o módulo ou o último inversor |

## Configuração comercial e formas de pagamento

| Método e rota | Acesso | Body | Resposta |
| --- | --- | --- | --- |
| `GET /admin/configuracoes-comerciais` | Equipe | — | `200 { configuracao: { margem, maoDeObraNoOrcamento, validadeDias, limiteDesconto, alteradoEm } }`. `maoDeObraNoOrcamento`: `item`, `nos_itens` ou `no_total` ([detalhes](orcamentos.md#documento-do-cliente)) |
| `PATCH /admin/configuracoes-comerciais` | Gestão | Os mesmos campos, menos `alteradoEm`, ao menos um | `200 { configuracao }`; `400` |
| `GET /admin/formas-pagamento` | Equipe | — | `200 { formas: [{ id, tipo, nome, taxaMensal, parcelasMinimas, parcelasMaximas, entradaMinima, carenciaMaximaDias, descontoAvista, ativa }] }` |
| `POST /admin/formas-pagamento` | Gestão | `{ tipo, nome, taxaMensal?, parcelasMinimas?, parcelasMaximas?, entradaMinima?, carenciaMaximaDias?, descontoAvista?, ativa? }` | `201 { forma }`; `400`; `409 FORMA_DUPLICADA` |
| `PATCH /admin/formas-pagamento/:id` | Gestão | Os mesmos campos, menos `tipo`, ao menos um | `200 { forma }`; `400`; `404 FORMA_NAO_ENCONTRADA`; `409 FORMA_DUPLICADA` |

`taxaMensal` é fração ao mês (0.015 = 1,5%); `null` significa não definida. Faixas e regras em [parametros.md](parametros.md#configuração-comercial).

## Usuários

| Método e rota | Acesso | Body | Resposta |
| --- | --- | --- | --- |
| `GET /admin/usuarios` | Gestão | — | `200 { usuarios: [{ id, nome, email, papel, criadoEm }] }`. O gestor não vê a conta do admin |
| `POST /admin/usuarios` | Gestão | `{ nome, email, senha, papel }` | `201 { usuario: { id, nome, email, papel } }`; `400`; `403`; `409 EMAIL_EM_USO` |
| `PATCH /admin/usuarios/:id` | Gestão | `{ nome?, email?, papel? }`, ao menos um | `200 { usuario }`; `400`; `403`; `404 USUARIO_NAO_ENCONTRADO`; `409 EMAIL_EM_USO`; `409 ALTERACAO_DO_PROPRIO_PAPEL` |
| `POST /admin/usuarios/:id/senha` | Gestão | `{ senha }` | `204`; `400`; `403`; `404 USUARIO_NAO_ENCONTRADO`; `409 REDEFINICAO_DA_PROPRIA_SENHA` |
| `DELETE /admin/usuarios/:id` | Gestão | — | `204` (desativa); `403`; `404 USUARIO_NAO_ENCONTRADO`; `409 EXCLUSAO_DA_PROPRIA_CONTA` |

Senha de 10 a 72 caracteres. `papel`: `gestor` ou `operador`. Redefinir a senha encerra as sessões abertas do usuário; a própria senha se troca por `POST /auth/senha`. As regras de quem pode o quê estão em [seguranca.md](seguranca.md#papéis).

## Orçamentos

As regras de negócio estão em [orcamentos.md](orcamentos.md). Toda rota é de nível **Equipe** e devolve o orçamento completo, exceto a lista e o `DELETE` do próprio orçamento.

Em todas as rotas com `:id`, um id inválido responde `400` e um orçamento inexistente responde `404 PROPOSTA_NAO_ENCONTRADA`. As que recalculam podem responder `503 SIMULACAO_INDISPONIVEL`, quando faltam dados de referência.

| Método e rota | Body | Resposta |
| --- | --- | --- |
| `GET /admin/propostas` | Query: `status?` (`rascunho`, `enviada`, `aceita`, `recusada`, `vencida`), `pagina?`, `porPagina?` | `200 { propostas: [{ id, clienteId, clienteNome, status, investimento, validaAte, versao, vencida, criadoEm }], pagina, porPagina, total }`. `enviada` inclui as vencidas; `vencida` traz só elas |
| `POST /admin/propostas` | `{ simulacao, kitId? }`. Sem `kitId`, vale o kit padrão | `201 { proposta }` em rascunho, com a lista do kit; `400 EQUIPAMENTO_INVALIDO` (produto inativo no kit); `404 SIMULACAO_NAO_ENCONTRADA` ou `KIT_NAO_ENCONTRADO`; `409 KIT_INCOMPLETO`; `422 SIMULACAO_SEM_CLIENTE` |
| `GET /admin/propostas/:id` | — | `200 { proposta }`: lê o que foi gravado, sem recalcular; `404 PROPOSTA_NAO_ENCONTRADA` |
| `PATCH /admin/propostas/:id` | `{ kitId?, revisao?, justificativa?, observacoes? }`, ao menos um além da justificativa. `kitId` refaz a lista pelo kit | `200 { proposta }`; `400 JUSTIFICATIVA_OBRIGATORIA` ou `EQUIPAMENTO_INVALIDO`; `404 KIT_NAO_ENCONTRADO`; `409 PROPOSTA_CONGELADA` ou `KIT_INCOMPLETO` |
| `POST /admin/propostas/:id/itens` | `{ equipamentoId, quantidade }` | `201 { proposta }`; `400 EQUIPAMENTO_INVALIDO` (inativo) ou `ENTRADA_INVALIDA` (fração em produto não fracionável); `404 EQUIPAMENTO_NAO_ENCONTRADO`; `409 ITEM_DUPLICADO` ou `PROPOSTA_CONGELADA` |
| `PATCH /admin/propostas/:id/itens/:itemId` | `{ equipamentoId?, quantidade? }`, ao menos um | `200 { proposta }`, com o item em `manual`; os mesmos erros da inclusão; `404 ITEM_NAO_ENCONTRADO` |
| `DELETE /admin/propostas/:id/itens/:itemId` | — | `200 { proposta }`; `404 ITEM_NAO_ENCONTRADO`; `409 ITEM_OBRIGATORIO` (último módulo ou inversor) ou `PROPOSTA_CONGELADA` |
| `POST /admin/propostas/:id/voltar-ao-kit` | — | `200 { proposta }`, com a lista do kit do orçamento e sem as edições; `409 KIT_INCOMPLETO` ou `PROPOSTA_CONGELADA` |
| `DELETE /admin/propostas/:id` | — | `204`; `404`; `409 PROPOSTA_CONGELADA` (só rascunho é excluído) |
| `POST /admin/propostas/:id/ajustes` | `{ tipo, descricao, modo, valor, justificativa? }` | `201 { proposta }`; `400 JUSTIFICATIVA_OBRIGATORIA` ou `VALOR_FINAL_INVALIDO`; `409 PROPOSTA_CONGELADA` |
| `DELETE /admin/propostas/:id/ajustes/:itemId` | — | `200 { proposta }`; `404 ITEM_NAO_ENCONTRADO`; `409 PROPOSTA_CONGELADA` |
| `POST /admin/propostas/:id/condicoes` | `{ formaPagamentoId, entrada?, parcelas?, carenciaDias? }` | `201 { proposta }`; `400 FORMA_INVALIDA` ou `ENTRADA_INVALIDA` (com `fields.parcelas`, `fields.carenciaDias` ou `fields.entrada`); `409 PROPOSTA_CONGELADA` |
| `DELETE /admin/propostas/:id/condicoes/:itemId` | — | `200 { proposta }`; `404 ITEM_NAO_ENCONTRADO`; `409 PROPOSTA_CONGELADA` |
| `POST /admin/propostas/:id/enviar` | — | `200 { proposta }` em `enviada`; `409 PROPOSTA_CONGELADA`; `422 PROPOSTA_SEM_CONDICAO` |
| `POST /admin/propostas/:id/nova-versao` | `{ kitId? }`. Sem ele, copia a lista; com ele, a lista nasce do kit | `201 { proposta }`; `409 PROPOSTA_EM_RASCUNHO` ou `RASCUNHO_JA_EXISTE` |
| `POST /admin/propostas/:id/duplicar` | `{ kitId? }`, como na nova versão | `201 { proposta }` |
| `PATCH /admin/propostas/:id/status` | `{ status }`: `enviada`, `aceita`, `recusada` | `200 { proposta }`; `400`; `404`; `409 PROPOSTA_EM_RASCUNHO` ou `PROPOSTA_VENCIDA` |

**Campos:**

- `revisao`: `{ performanceRatio? (0,70 a 0,85), simultaneidade? (0,10 a 0,70), telhado?: { horasDeSol?, orientacao?, inclinacao? } }`. Substitui a anterior inteira. Para fixar a quantidade de módulos, altere o item do módulo.
- Item: `quantidade` maior que zero, com até 2 casas, até 1.000.000; fração só em produto fracionável. Qualquer produto ativo do cadastro entra, uma vez só.
- `justificativa`: 3 a 500 caracteres. `observacoes`: até 2.000 caracteres ou `null`.
- Ajuste: `tipo` é `desconto` ou `acrescimo`; `modo` é `valor` (em reais) ou `percentual` (fração, até 1: 0.05 = 5%).
- Condição: sem `entrada`, vale a mínima da forma; sem `parcelas`, o máximo da forma; sem `carenciaDias`, zero.

**Objeto `proposta`:**

```
{
  id, clienteId, status, vencida, versao, propostaRaizId, observacoes, investimento, validaAte, criadaEm, emitidaEm,
  escolhas: { kitId, revisao? },
  cliente: { nome, email, telefone, cep },
  itens: [{ id, equipamentoId, codigo, nome, tipo, unidade, fracionavel, departamento, origem, base, fator, quantidade, precoUnitario, custo }],
  documento: { maoDeObra, mostraValores, itens: [{ departamento, nome, unidade, quantidade, valor }] },
  precos: { subtotal, margem, calculado, ajustes, investimento },
  ajustes: [{ id, tipo, descricao, modo, valor, justificativa, valorEmReais }],
  condicoes: [{ id, formaPagamentoId, nome, tipo, taxaMensal, parcelas, carenciaDias, entrada, valorParcela, valorTotal, economiaMensalMenosParcela }],
  revisao,
  estimadoPeloSimulador: { investimento, economiaMensalMedia, paybackSimplesAnos, kwpInstalado },
  configuracaoUsada: { margem, maoDeObraNoOrcamento, validadeDias, limiteDesconto },
  historico: [{ tipo, descricao, justificativa, usuario, criadoEm }],
  versoes: [{ id, versao, status, investimento, validaAte, criadoEm }],
  local, pedido, dimensionamento, coberturaAlcancada, indicadores, primeiroAno, resumoAnual, premissas, fioB, bandeira, alertas
}
```

- Os blocos da última linha são os mesmos da simulação completa (`GET /admin/simulacoes/:codigo`). `investimentoEstimado` não aparece, porque aqui vale o valor final. `dimensionamento.potenciaModuloW` é `null` quando a lista tem mais de um modelo de módulo.
- `itens` é para a equipe: traz custo, origem (`kit` ou `manual`) e a regra do kit (`base`, `fator`). `documento` é o que vai ao cliente, sem custo; `valor` é `null` quando `mostraValores` é `false`. Os valores do documento somam `precos.calculado`.
- `alertas` inclui os avisos da lista: `MODULOS_DIFERENTES`, `GERACAO_ACIMA_DO_CONSUMO` e `GERACAO_ABAIXO_DO_CONSUMO` ([avisos](orcamentos.md#avisos)).
- `valorEmReais` é negativo no desconto. `economiaMensalMenosParcela` é `null` à vista.
- `investimento` é o valor final do orçamento.
- Orçamentos antigos reabrem como foram gravados: campos acrescentados depois podem faltar.

## Importações

| Método e rota | Acesso | Resposta |
| --- | --- | --- |
| `GET /admin/importacoes` | Admin | `200 { importacoes: [{ tipo, descricao, agenda, ultimaExecucao, ultimoSucessoEm, desatualizada }] }` |
| `POST /admin/importacoes/:tipo` | Admin | Roda na hora e responde ao terminar: `200 { importacao: { tipo, id, status, iniciadaEm, finalizadaEm, linhasGravadas, mensagem } }`; `404 IMPORTACAO_DESCONHECIDA`; `409 IMPORTACAO_EM_ANDAMENTO` |

- `ultimaExecucao` tem o formato de `importacao`, sem `tipo`, ou é `null`.
- `desatualizada`: sem sucesso há mais de 2 dias, ou nunca.
- `status`: `executando`, `sucesso`, `sem_alteracao` ou `erro`.
- Falha da fonte não é erro HTTP: volta `200` com `status: "erro"` e o motivo em `mensagem`.

## Códigos de erro

| Status | `code` | Quando |
| --- | --- | --- |
| 400 | `JSON_INVALIDO` | O corpo não é um JSON válido |
| 400 | `ENTRADA_INVALIDA` | Falhou na validação; `fields` diz o campo e o motivo |
| 400 | `DISTRIBUIDORA_OBRIGATORIA` | Município com mais de uma distribuidora e `distribuidora` não enviada |
| 400 | `DISTRIBUIDORA_INVALIDA` | `distribuidora` fora das opções do CEP |
| 400 | `EQUIPAMENTO_INVALIDO` | Produto inativo incluído num kit ou num orçamento, ou já na lista de um rascunho que vai ser recalculado |
| 400 | `CATEGORIA_INVALIDA` | Produto em departamento, em categoria com subcategorias ou inativa; categoria no quarto nível |
| 400 | `FORMA_INVALIDA` | Forma de pagamento inativa ou inexistente |
| 400 | `JUSTIFICATIVA_OBRIGATORIA` | Revisão sem motivo, ou descontos acima do limite sem motivo. Traz `fields.justificativa` |
| 400 | `VALOR_FINAL_INVALIDO` | Os ajustes deixariam o orçamento sem valor a pagar |
| 400 | `SENHA_ATUAL_INCORRETA` | A senha atual informada na troca não confere. Traz `fields.senhaAtual` |
| 401 | `CREDENCIAIS_INVALIDAS` | Login com e-mail ou senha errados |
| 401 | `NAO_AUTENTICADO` | Rota protegida sem o cookie `sessao` |
| 401 | `SESSAO_INVALIDA` | Token expirado, adulterado, de usuário excluído ou emitido antes da última troca de senha |
| 403 | `SEM_PERMISSAO` | O papel não dá acesso à rota, ou a ação é reservada ao admin |
| 404 | `NAO_ENCONTRADO` | Rota inexistente em `/api` |
| 404 | `CEP_NAO_ENCONTRADO` | O CEP não existe |
| 404 | `CLIENTE_NAO_ENCONTRADO` | Cliente que não existe |
| 404 | `SIMULACAO_NAO_ENCONTRADA` | Código de simulação que não existe |
| 404 | `PROPOSTA_NAO_ENCONTRADA` | Orçamento que não existe |
| 404 | `ITEM_NAO_ENCONTRADO` | Item, ajuste ou condição que não é deste orçamento, ou item que não é deste kit |
| 404 | `EQUIPAMENTO_NAO_ENCONTRADO` | Produto que não existe |
| 404 | `KIT_NAO_ENCONTRADO` | Kit que não existe |
| 404 | `CATEGORIA_NAO_ENCONTRADA` | Categoria do mercadológico que não existe |
| 404 | `FORMA_NAO_ENCONTRADA` | Forma de pagamento que não existe |
| 404 | `USUARIO_NAO_ENCONTRADO` | Usuário que não existe ou foi excluído |
| 404 | `IMPORTACAO_DESCONHECIDA` | Tipo de importação que não existe |
| 409 | `PEDIDO_JA_ENVIADO` | A simulação já tem um pedido de proposta |
| 409 | `EQUIPAMENTO_DUPLICADO` | Mesmo código, ou mesmo tipo, fabricante e modelo |
| 409 | `KIT_DUPLICADO` | Mesmo nome de kit |
| 409 | `KIT_PADRAO_INCOMPLETO` | A mudança deixaria o kit padrão sem módulo ou sem inversor ativo, ou o kit escolhido como padrão não tem os dois |
| 409 | `ITEM_DUPLICADO` | Produto que já está no kit ou no orçamento, segundo módulo no kit ou inversor de potência repetida |
| 409 | `ITEM_OBRIGATORIO` | A lista do orçamento ficaria sem módulo ou sem inversor |
| 409 | `KIT_INCOMPLETO` | O kit escolhido para o orçamento, ou o padrão, não tem módulo e inversor ativos |
| 409 | `CATEGORIA_DUPLICADA` | Mesmo nome de categoria sob o mesmo pai |
| 409 | `CATEGORIA_EM_USO` | Subdividir categoria com produtos, ou desativar com subcategoria ou produto ativo |
| 409 | `FORMA_DUPLICADA` | Mesmo nome de forma de pagamento |
| 409 | `EMAIL_EM_USO` | E-mail de outro usuário, mesmo excluído |
| 409 | `EXCLUSAO_DA_PROPRIA_CONTA` | Ninguém exclui a própria conta |
| 409 | `ALTERACAO_DO_PROPRIO_PAPEL` | Ninguém muda o próprio papel |
| 409 | `REDEFINICAO_DA_PROPRIA_SENHA` | A própria senha se troca pela conta, informando a atual |
| 409 | `PROPOSTA_CONGELADA` | Tentativa de alterar um orçamento já enviado |
| 409 | `PROPOSTA_EM_RASCUNHO` | Mudar o status ou criar versão de um rascunho |
| 409 | `RASCUNHO_JA_EXISTE` | A família de versões já tem um rascunho |
| 409 | `PROPOSTA_VENCIDA` | Passar a `aceita` um orçamento com a validade passada |
| 409 | `IMPORTACAO_EM_ANDAMENTO` | A mesma importação começou há menos de 30 min e não terminou |
| 413 | `CORPO_GRANDE_DEMAIS` | Corpo acima de 100 kB |
| 422 | `REGIAO_NAO_ATENDIDA` | Nenhuma distribuidora com tarifa para o município |
| 422 | `SIMULACAO_SEM_CLIENTE` | Orçamento para simulação sem pedido de proposta |
| 422 | `PROPOSTA_SEM_CONDICAO` | Enviar sem nenhuma condição de pagamento |
| 429 | `MUITAS_REQUISICOES` | Passou do limite de requisições |
| 500 | `ERRO_INTERNO` | Erro não previsto; mensagem genérica, sem detalhes |
| 503 | `CEP_INDISPONIVEL` | ViaCEP fora do ar ou lento |
| 503 | `SIMULACAO_INDISPONIVEL` | Falta tarifa, Fio B, irradiação do município, IPCA/Selic ou kit padrão completo no banco |
