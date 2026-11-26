# Banco de dados

PostgreSQL 16 ou mais novo, acessado pelo Knex. Só os repositories usam o Knex; o resto do código não vê SQL.

## Convenções

- Tabelas e colunas em `snake_case`, em português e no singular (`cliente`, `tarifa`).
- Toda tabela tem `id`, `criado_em` e `atualizado_em` (`timestamptz`, em UTC). O fuso de São Paulo só entra na tela e no agendador.
- Dinheiro, tarifa e energia ficam em colunas `numeric`. O driver devolve texto, o repository converte para `Decimal`, e o resto do código só vê `Decimal`.
- Colunas `date` chegam como texto `AAAA-MM-DD` (configurado em `database/conexao.ts`), sem risco de mudar o dia pelo fuso.
- Cada tabela tem uma interface em `tipos/tabelas.ts`, com os tipos que o driver devolve.
- Consultas sempre pelo construtor do Knex, com `.select(...)` de colunas explícitas. `knex.raw` só com parâmetros (`?`), nunca com texto concatenado.
- Operações que gravam em mais de uma tabela usam `db.transaction`.

## Relações

```mermaid
erDiagram
    municipio ||--o| irradiacao_municipio : tem
    municipio ||--o{ municipio_distribuidora : atendido_por
    distribuidora ||--o{ municipio_distribuidora : atende
    distribuidora ||--o{ tarifa : publica
    municipio ||--o{ cep_cache : contem
    municipio ||--o{ simulacao : local
    tarifa ||--o{ simulacao : usada_em
    irradiacao_municipio ||--o{ simulacao : usada_em
    cliente |o--o{ simulacao : pediu
    cliente ||--o{ proposta : recebe
    simulacao ||--o{ proposta : origem
    proposta |o--o{ proposta : versoes
    proposta ||--o{ proposta_item : tem
    equipamento ||--o{ proposta_item : orcado_em
    proposta ||--o{ proposta_ajuste : tem
    proposta ||--o{ proposta_condicao : tem
    proposta ||--o{ proposta_evento : registra
    forma_pagamento ||--o{ proposta_condicao : copiada_em
    usuario |o--o{ proposta : criou
    usuario |o--o{ proposta_evento : fez
    importacao |o--o{ tarifa : gravou
    importacao |o--o{ indicador_economico : gravou
    importacao |o--o{ municipio_distribuidora : gravou
    importacao |o--o{ bandeira_tarifaria : gravou
    categoria_produto |o--o{ categoria_produto : subdivide
    categoria_produto ||--o{ equipamento : classifica
    kit ||--o{ kit_item : tem
    equipamento ||--o{ kit_item : compoe
```

## Tabelas de referência

Alimentadas pelas cargas e importações ([integracoes-e-importacoes.md](integracoes-e-importacoes.md)). O resto do sistema só lê.

| Tabela | Colunas | Observação |
| --- | --- | --- |
| `municipio` | `codigo_ibge` (único, 7 dígitos), `nome`, `uf` (índice) | Os 5.571 municípios do Brasil. É a chave das tabelas por município |
| `irradiacao_municipio` | `codigo_ibge` (único, FK), `hsp_anual`, `hsp_jan` … `hsp_dez` (`numeric(6,3)`) | HSP em horas por dia = Wh/m² por dia ÷ 1000, no plano inclinado igual à latitude |
| `distribuidora` | `cnpj` (único), `sigla`, `nome` | O CNPJ identifica, porque a sigla muda depois de incorporações |
| `municipio_distribuidora` | `codigo_ibge`, `distribuidora_id` (únicos juntos), `conjuntos`, `sugerida`, `importacao_id` | Trocada inteira a cada importação. `sugerida`: a de mais conjuntos no município |
| `tarifa` | `distribuidora_id`, `subgrupo`, `modalidade`, `classe`, `subclasse`, `te_rs_kwh`, `tusd_rs_kwh`, `fio_b_rs_kwh`, `inicio_vigencia`, `fim_vigencia`, `importacao_id` | R$/kWh sem impostos, `numeric(12,6)`. Única por distribuidora + subgrupo + modalidade + classe + subclasse + início: vigência nova é linha nova. `fio_b_rs_kwh` pode ser vazio |
| `indicador_economico` | `serie`, `data` (únicos juntos), `valor`, `importacao_id` | Valores em %. Séries SGS 433, 13522 e 432 |
| `bandeira_tarifaria` | `competencia` (único, primeiro dia do mês), `nome`, `adicional_rs_kwh` (`numeric(10,6)`), `importacao_id` | Uma linha por mês desde 2015. `nome`: `verde`, `amarela`, `vermelha_p1`, `vermelha_p2` ou `escassez_hidrica`. R$/kWh sem impostos, zero na verde |
| `importacao` | `tipo`, `status`, `iniciada_em`, `finalizada_em`, `versao_da_fonte`, `linhas_gravadas`, `mensagem` | Uma linha por execução de cada importação. Também é a trava contra execuções simultâneas |
| `cep_cache` | `cep` (único), `codigo_ibge` (FK) | Só CEP e município, nunca o endereço |

## Dados de raiz e dados de usuário

| Grupo | Tabelas | Origem |
| --- | --- | --- |
| Raiz | `municipio`, `irradiacao_municipio`, `distribuidora`, `municipio_distribuidora`, `tarifa`, `bandeira_tarifaria`, `indicador_economico`, `cep_cache`, `importacao` | Cargas e importações das fontes externas. O sistema depende delas para simular |
| Usuário | `cliente`, `simulacao`, `proposta` e as tabelas dela, `equipamento`, `categoria_produto`, `kit`, `kit_item`, `configuracao_comercial`, `forma_pagamento`, `usuario` | Cadastradas e mudadas pela equipe e pelos visitantes |

Em desenvolvimento, quando uma mudança grande deixaria os dados antigos incoerentes, `npm run resetar-dados -- --confirmar` apaga os dados de usuário, inclusive produtos e kits, e grava de novo os valores iniciais das migrations para o mercadológico, a configuração comercial e as formas de pagamento. O kit genérico não volta: o banco fica sem produtos, para a equipe cadastrar os reais. Os dados de raiz ficam. Depois, crie o primeiro acesso com `npm run criar-admin` e cadastre um kit padrão completo ([kits](api.md#kits)); sem ele, a simulação responde `503 SIMULACAO_INDISPONIVEL`.

## Clientes e simulações

| Tabela | Colunas | Observação |
| --- | --- | --- |
| `cliente` | `nome`, `email` (índice), `telefone`, `cep`, `aceite_em` (obrigatório), `logradouro`, `numero`, `complemento`, `bairro`, `contato_preferido`, `melhor_horario`, `autoriza_calibracao` | Gravada só pelo pedido de proposta. E-mail em minúsculas e telefone só com números. Excluída a pedido do titular, junto com as simulações e os orçamentos ([segurança](seguranca.md#pedidos-do-titular)) |
| `simulacao` | `codigo` (UUID, único), `cep`, `codigo_ibge`, `tarifa_id`, `irradiacao_id`, `versao_parametros`, `cliente_id` (opcional), `entrada` e `resultado` (JSONB) | Detalhes em [simulacao.md](simulacao.md#o-que-fica-gravado). Sem pedido de proposta, sai na limpeza com o prazo escolhido pela gestão |

## Orçamentos

| Tabela | Colunas | Observação |
| --- | --- | --- |
| `equipamento` | `tipo` (`modulo`, `inversor`, `material`, `servico`, `mao_de_obra`), `codigo` (único, opcional), `nome`, `categoria_id`, `fabricante`, `modelo` (únicos juntos com o tipo), `unidade` (texto livre, até 20), `fracionavel`, `multiplo_venda`, `potencia_w`, `degradacao_anual` (só módulo), `registro_inmetro`, `especificacoes` (JSONB), `preco`, `ativo` | Cadastro de produtos e serviços com preço (custo), editado pela gestão. Fabricante, modelo e potência obrigatórios em módulo e inversor, que nunca são fracionáveis (restrições no banco) |
| `categoria_produto` | `pai_id`, `nivel` (1 a 3), `nome` (único sob o mesmo pai, sem diferenciar maiúsculas), `ativa` | Mercadológico: departamento, categoria e subcategoria |
| `kit` | `nome` (único), `descricao`, `padrao` (um só, por índice parcial), `ativo` | O kit padrão é o do simulador |
| `kit_item` | `kit_id` (cascade), `equipamento_id`, `base` (`dimensionamento`, `por_projeto`, `por_modulo`, `por_kwp`, `por_inversor`), `fator` (maior que zero) | Um produto por kit. Módulo e inversores entram pelo dimensionamento |
| `proposta` | `cliente_id`, `simulacao_id`, `status`, `investimento`, `valida_ate`, `snapshot` e `escolhas` (JSONB), `versao`, `proposta_raiz_id`, `observacoes`, `criada_por` | `status`: `rascunho`, `enviada`, `aceita`, `recusada`. `escolhas`: `kitId`, `revisao` |
| `proposta_item` | `proposta_id` (cascade), `equipamento_id`, `origem` (`kit`, `manual`), `base`, `fator`, `quantidade`, `criado_por` | Um produto por orçamento. Item do kit tem base e fator; item manual tem quantidade (restrição no banco) |
| `proposta_ajuste` | `proposta_id` (cascade), `tipo`, `descricao`, `modo`, `valor` (`numeric(12,4)`), `justificativa`, `criado_por` | Em reais ou fração do preço calculado |
| `proposta_condicao` | `proposta_id` (cascade), `forma_pagamento_id`, `nome`, `tipo`, `taxa_mensal`, `desconto_avista`, `entrada_minima`, `entrada`, `parcelas`, `carencia_dias`, `criado_por` | Guarda a cópia da forma. `entrada` vazia significa a mínima da forma |
| `proposta_evento` | `proposta_id` (cascade), `usuario_id`, `tipo`, `descricao`, `justificativa` | Histórico das ações |

Excluir um rascunho apaga itens, ajustes, condições e eventos junto, por cascade. Orçamento enviado só sai do banco junto com o cliente, quando o titular pede a exclusão.

## Usuários e configuração

| Tabela | Colunas | Observação |
| --- | --- | --- |
| `usuario` | `nome`, `email` (único, minúsculo), `senha_hash` (bcrypt, custo 12), `papel` (`admin`, `gestor`, `operador`; padrão `operador`), `ativo`, `sessoes_validas_desde` | Nunca sai do backend com `senha_hash`. Token emitido antes de `sessoes_validas_desde`, gravada na troca ou redefinição da senha, não vale. Excluir desativa: não entra mais, some das listas, segue no histórico e o e-mail não volta a ser usado |
| `configuracao_comercial` | `margem`, `mao_de_obra_no_orcamento` (`item`, `nos_itens`, `no_total`), `validade_dias`, `limite_desconto`, `alterado_por` | Só insere: a linha mais recente vale. Valores iniciais em [parametros.md](parametros.md#configuração-comercial) |
| `forma_pagamento` | `tipo` (`avista`, `parcelado`, `financiado`), `nome` (único), `taxa_mensal` (vazia = não definida), `parcelas_minimas`, `parcelas_maximas`, `entrada_minima`, `carencia_maxima_dias`, `desconto_avista`, `ativa`, `alterado_por` | Valores iniciais em [parametros.md](parametros.md#formas-de-pagamento) |

## Migrations

Ficam em `migrations/`, aplicadas em ordem pelo nome do arquivo:

| Arquivo | O que faz |
| --- | --- |
| `20261030235709_cria_usuario` | Tabela `usuario` |
| `20261103021736_cria_tabelas_de_referencia` | `municipio`, `distribuidora`, `importacao`, `tarifa`, `irradiacao_municipio`, `indicador_economico`, `cep_cache` |
| `20261103021738_cria_cliente` | Tabela `cliente` |
| `20261103025645_cria_simulacao` | Tabela `simulacao` |
| `20261103030408_liga_cliente_a_simulacao` | `simulacao.cliente_id` |
| `20261103174919_cria_equipamento_e_proposta` | `equipamento` e `proposta` |
| `20261103181533_cria_municipio_distribuidora` | `municipio_distribuidora`; a distribuidora passa a ser identificada pelo CNPJ |
| `20261104120000_cria_papeis_de_usuario` | Papéis `gestor` e `operador`; coluna `ativo` |
| `20261104120100_cria_configuracao_comercial` | `configuracao_comercial` e `forma_pagamento`, com os valores iniciais |
| `20261104120200_acrescenta_dados_do_cliente` | Endereço, contato e autorização em `cliente` |
| `20261104120300_completa_orcamentos` | Rascunho, versões, `escolhas`, `proposta_ajuste`, `proposta_condicao`, `proposta_evento` |
| `20261118120000_acrescenta_validade_das_sessoes` | `usuario.sessoes_validas_desde` |
| `20261123210709_cria_bandeira_tarifaria` | Tabela `bandeira_tarifaria` |
| `20261124003331_converte_consumo_mensal_antigo` | Reescreve o consumo de janeiro a dezembro das simulações antigas (`consumoMensalKwh`) no histórico na ordem da conta, a partir do mês da simulação, sem perder nenhum mês. O `down` volta ao formato antigo |
| `20261124133854_cria_mercadologico` | `categoria_produto`, com a proposta inicial de 9 departamentos |
| `20261124133855_amplia_cadastro_de_produtos` | `equipamento` passa a aceitar material e serviço, com código, nome, categoria, unidade, múltiplo de venda, especificações e registro do INMETRO. Os módulos e inversores existentes ganham nome e categoria. O `down` apaga materiais e serviços |
| `20261124133857_cria_kit_e_kit_generico` | `kit` e `kit_item`, com o kit padrão genérico e os produtos dele |
| `20261124133858_remove_custo_de_referencia_por_kwp` | Tira `custo_referencia_por_kwp` de `configuracao_comercial`: o investimento estimado vem do kit. O `down` volta com R$ 4.000 |
| `20261125014732_orcamento_por_itens` | `proposta_item`; unidade livre e `fracionavel` em `equipamento`, com o tipo `mao_de_obra`; `mao_de_obra_no_orcamento` no lugar de `instalacao_por_kwp` em `configuracao_comercial`. O `down` volta com R$ 700 por kWp; mão de obra vira serviço, e unidade fora da lista antiga vira `un` |

```
npm run db:migrate                     # aplica as pendentes
npm run db:rollback                    # desfaz o último lote
npm run db:nova-migration -- <nome>    # cria o arquivo
```

**Regras:**

- Toda migration tem `up` e `down`.
- Nunca edite uma migration já aplicada: crie outra.
- Apagar ou renomear uma coluna com dados exige cuidado e aprovação.
- `npm run test:integracao` aplica, desfaz e reaplica todas as migrations a cada execução ([testes.md](testes.md#testes-no-banco-real)). Para uma migration que transforma dados, confira também numa cópia do banco antes de aplicar em dados reais.

**Atenção ao desfazer:** o `down` de papéis e orçamentos converte dados para caber no esquema anterior. `gestor` e `operador` viram `usuario`, e rascunhos viram `enviada`. Os valores originais não voltam com um novo `up`. O `down` da migration de 18/11 só apaga a data de corte das sessões.

Migrations de módulos ficam na pasta do próprio módulo, registradas em `knexfile.ts` ([arquitetura.md](arquitetura.md#módulos)).
