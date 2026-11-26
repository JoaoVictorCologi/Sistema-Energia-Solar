# Área restrita

Área usada pela equipe para atender os pedidos, montar orçamentos e administrar as regras comerciais. Fica em `/admin`.

## Papéis

| Papel | Quem é | O que acessa |
| --- | --- | --- |
| `admin` | A pessoa de TI, criada por script no backend (`npm run criar-admin`) | Tudo, inclusive importações e a criação de gestores |
| `gestor` | Responsável pela operação, criado pelo admin | Tudo, menos importações. Não vê nem altera a conta do admin |
| `operador` | Demais usuários, criados pela gestão | Painel, clientes, simulações e orçamentos |

| Tela | Operador | Gestor | Admin |
| --- | --- | --- | --- |
| Painel, Clientes, Simulações, Orçamentos, Minha conta | Sim | Sim | Sim |
| Exportar e excluir dados de cliente, limpeza de simulações | Não | Sim | Sim |
| Produtos, Kits, Mercadológico, Configurações, Usuários | Não | Sim | Sim |
| Importações | Não | Não | Sim |

As regras estão em `src/utils/papeis.ts` (`temAcesso` e os níveis `equipe`, `gestao` e `admin`). O menu em `LayoutAdmin.tsx` e a guarda `RotaDoNivel` usam essas regras. Elas só organizam a tela: **quem decide é a API**, lendo o papel no banco a cada requisição. Excluir ou rebaixar um usuário vale na hora, mesmo com a sessão aberta.

## Telas

### Painel

Mostra o caminho do atendimento: pedidos novos, orçamentos em rascunho, enviados (com os vencidos) e aceitos (com os recusados). Abaixo, o valor aceito no mês e as contagens de clientes e simulações. Cada número leva à lista filtrada. O admin também vê a situação da última importação de tarifas.

### Clientes

Lista com busca por nome ou e-mail. O detalhe traz:

- contato, CEP, endereço da instalação e preferências de contato;
- registro do aceite do uso dos dados e da autorização de calibração;
- cada simulação, com todas as respostas que o cliente deu sobre a casa (`RespostasDoCliente`) e o link para o cálculo completo;
- os orçamentos do cliente e o botão para criar um novo a partir de uma simulação (`GerarProposta`): a equipe escolhe o kit, com o padrão já marcado, e o orçamento abre em rascunho com a lista do kit.

**Dados do titular (LGPD), só para a gestão** (`DadosDoTitular`):

- **Exportar dados:** baixa `dados-do-cliente-<id>.json`, com o cadastro, as simulações com as respostas e todos os orçamentos, em todas as versões, com o que foi oferecido: itens com quantidade e unidade, condições de pagamento, valor, validade, observações e a cópia do cadastro. A composição interna do preço fica de fora. O arquivo é a resposta da API gravada como veio, então um campo novo no backend entra sem mudança na tela.
- **Excluir dados:** abre um `<dialog>` que diz quantas simulações e quantos orçamentos saem, inclusive os aceitos, avisa que não há como desfazer e oferece exportar antes. O diálogo cobre a página, então o erro da exportação e o da exclusão aparecem dentro dele. Depois da exclusão, a tela volta à lista de clientes.

### Simulações

Tudo o que passou pelo simulador, com filtros por período, cidade e existência de pedido de proposta. Simulação sem pedido não tem cliente e não pode virar orçamento.

A data de cada linha abre o **detalhe da simulação** (`/admin/simulacoes/:codigo`, em `DetalheDaSimulacao.tsx`), para toda a equipe. O visitante viu só um resumo; o detalhe mostra o cálculo inteiro, como foi gravado:

- local, distribuidora, consumo, ligação e o cliente ligado, com link, ou “Sem pedido de proposta”;
- todos os alertas, inclusive `PREMISSAS_ESTIMADAS` e os de inversor, de tarifa e de bandeiras;
- sistema com módulo e inversor, investimento estimado, economia, retorno e cobertura;
- a composição do investimento: cada item do kit padrão na quantidade do sistema, com o preço de custo do dia, o custo do kit, a margem e o total que o visitante viu;
- as respostas do cliente;
- premissas e indicadores: tarifa, vigência, Fio B, bandeira média, tributos, irradiação, aproveitamento, simultaneidade, retorno com desconto, TIR e VPL;
- o Fio B, como o cliente viu, e a bandeira tarifária mês a mês, que o cliente viu resumida numa frase;
- os gráficos e as tabelas do primeiro ano e dos 25 anos.

Simulações gravadas antes de o Fio B, a bandeira ou o kit padrão entrarem no resultado abrem sem o bloco correspondente; nelas, o investimento aparece como “pelo custo de referência por kWp”.

**Limpeza de simulações sem pedido, só para a gestão** (`LimpezaDeSimulacoes`): a gestão escolhe o prazo, de 30 a 3.650 dias (sugestão: 90), e vê a prévia, como “12 simulações criadas antes de 24/08/2026 serão excluídas”, sem nada ser apagado. A exclusão pede confirmação e recarrega a lista. Simulações com pedido de proposta nunca entram: só saem com a exclusão do cliente.

### Orçamentos

Lista com filtros por status: rascunho, enviada, aceita, recusada e vencida. O detalhe é o editor, descrito abaixo.

### Produtos

`/admin/produtos`, em `Produtos.tsx`. O cadastro de tudo o que tem preço de custo: módulos, inversores, materiais, serviços e mão de obra. Na API, o produto se chama `equipamento`.

- **Cadastro:** o tipo define os campos. Módulo e inversor pedem fabricante, modelo e potência (o inversor em kW na tela, enviado em W), e o módulo aceita a degradação anual; os dois vão sempre em quantidade inteira. Material, serviço e mão de obra pedem nome e unidade e aceitam o múltiplo de venda (caixa com 100, rolo de 50 m) e a marca **Fracionável**, para quantidade com 2 casas (metro de cabo, kWp de mão de obra). Todos têm categoria do mercadológico, código interno, registro no INMETRO, até 20 especificações e preço. A tela confere categoria, preço, unidade e os campos obrigatórios do tipo antes de enviar.
- **Unidade:** texto livre de até 20 caracteres, com sugestões (un, m, par, cx, rolo, kit, kWp). Aparece como foi cadastrada, inclusive no documento do cliente, e o preço é mostrado por ela: “R$ 6,50/m”.
- **Lista:** filtros por tipo e departamento e busca por nome, código, fabricante ou modelo, guardados na URL. Cada produto abre para edição; tipo, fabricante, modelo e potência não mudam depois do cadastro.
- **Ativação:** produto inativo some das escolhas e dos kits novos. A API não deixa desativar o único módulo ou o último inversor ativo do kit padrão, e a tela mostra o motivo.
- **Preço:** vale para os próximos cálculos: o rascunho acompanha, e o orçamento enviado guarda o preço do envio. Produto inativo não entra em lista nova; se já estiver num rascunho, trava o recálculo até ser trocado ou retirado.

As peças comuns ao cadastro e à edição ficam em `components/admin/cadastro/CamposDoProduto.tsx`.

### Kits

`/admin/kits` (`Kits.tsx`) e `/admin/kits/:id` (`DetalheDoKit.tsx`). Um kit é a lista do que vai numa instalação. O **kit padrão** é o que o simulador público usa no investimento estimado: a soma dos itens, nas quantidades do sistema indicado, com a margem da configuração comercial. É também o ponto de partida do orçamento, quando a equipe não escolhe outro kit.

| Item | Como entra |
| --- | --- |
| Módulo | Um só, sem regra: a quantidade vem do dimensionamento |
| Inversores | Vários, de potências diferentes: o dimensionamento escolhe o compatível |
| Materiais, serviços e mão de obra | Com fator e base (por projeto, por módulo, por kWp ou por inversor). Quantidade = fator × base, arredondada para cima: no múltiplo de venda; sem ele, na unidade inteira, ou com 2 casas no produto fracionável |

- **Kit novo:** nasce vazio e abre direto no detalhe, para incluir os itens.
- **Padrão:** “Tornar padrão do simulador” só fica disponível no kit ativo e completo (um módulo e um inversor ativos), e o kit anterior deixa de ser padrão. O padrão não se desativa nem perde o módulo ou o último inversor: a API recusa, e a tela mostra o motivo.
- **Regra:** o fator e a base de cada material, serviço ou mão de obra mudam na própria linha.

### Mercadológico

`/admin/mercadologico`, em `Mercadologico.tsx`. A árvore de departamento › categoria › subcategoria, com a proposta inicial de 9 departamentos. Cada nível tem renomear, desativar e criar o nível seguinte. O produto fica numa categoria sem subcategorias, do segundo nível em diante.

- Nada é excluído: o que sai fica inativo, e categoria inativa só aparece no cadastro como a atual de um produto.
- A API recusa subdividir uma categoria com produtos e desativar uma com subcategoria ou produto ativo; a mensagem aparece junto da categoria.

### Configurações

**Configuração comercial:** margem, validade do orçamento, limite de desconto sem justificativa e como a mão de obra aparece no documento do cliente. A margem vale para o orçamento e para o investimento estimado do simulador, que soma o kit padrão. A mão de obra é um produto como os outros, com preço por unidade (kWp, projeto), e não há mais valor de instalação por kWp na configuração.

| Mão de obra no documento | O cliente vê |
| --- | --- |
| Como item | A mão de obra na lista, com o valor dela |
| Embutida nos itens | A lista sem a mão de obra; o valor dela fica distribuído entre os outros itens |
| Só no total | A lista sem a mão de obra e sem valores: só as quantidades e o valor do conjunto |

O valor final é o mesmo nas três opções.

**Formas de pagamento:** à vista, parcelado e financiado, com taxa ao mês, limites de parcelas, entrada mínima, carência e desconto à vista. Parcelado e financiado só podem ficar ativos com a taxa preenchida (zero significa sem juros). As formas ativas aparecem nos orçamentos; o simulador público não mostra parcela, só pergunta como o cliente prefere pagar.

As alterações valem para os próximos cálculos: orçamento enviado guarda os valores que usou.

### Usuários

| Ação | Regra |
| --- | --- |
| Criar | Senha de 10 a 72 caracteres. O gestor cria operadores; só o admin cria gestores |
| Editar | Nome, e-mail e papel. A própria conta não muda de papel pela tela, para ninguém perder o acesso sem querer. Ao salvar a própria conta, o cabeçalho e Minha conta leem de novo o usuário da sessão (`recarregarUsuario`, no `AuthContext`) |
| Redefinir senha | Feita pela gestão, só na conta de outra pessoa. Encerra na hora as sessões abertas dela. Na própria linha aparece o link para Minha conta |
| Excluir | Bloqueia o login na hora, mantém a conta ligada ao histórico dos orçamentos e não libera o e-mail para uso de novo. Ninguém exclui a própria conta |
| Conta do admin | Não muda pela gestão de usuários, e o gestor nem a vê na lista. A própria TI troca a senha em Minha conta |

### Minha conta

Para os três papéis, no fim do menu. Mostra nome, e-mail e papel e permite trocar a própria senha, informando a atual. A nova senha tem de 10 a 72 caracteres e precisa ser diferente da atual. A sessão em uso continua aberta, porque a resposta traz um cookie novo, e as outras sessões da conta são encerradas.

### Importações

Exclusiva do admin. Mostra cada importação de dados oficiais, a agenda em texto (“Todo dia às 06:00”), a última execução e um aviso quando os dados estão desatualizados. O botão “Atualizar agora” roda a importação e aguarda o fim. A lista vem da API: tarifas, indicadores, distribuidoras e bandeiras, e qualquer importação nova aparece sem mudar a tela.

## Ciclo do orçamento

```
              enviar                 marcar
 rascunho ─────────────► enviada ─────────────► aceita ou recusada
    ▲                       │
    │     nova versão       │  validade passou
    └───────────────────────┤  (vencida: não pode ser aceita)
```

| Estado | O que pode acontecer |
| --- | --- |
| `rascunho` | Editar tudo. Cada alteração recalcula com a tarifa, os preços e a configuração do dia. Pode ser excluído |
| `enviada` | Congelada: reabrir só lê a cópia gravada, e a edição fica indisponível. Pode mudar de status, gerar nova versão ou ser duplicada |
| `aceita` e `recusada` | Mesmas ações do enviado, sem edição |
| Vencida | Não é um status gravado: é `enviada` com a validade passada (`vencida: true`). Pode ser recusada ou refeita em nova versão |

**Nova versão** cria um rascunho ligado ao mesmo orçamento, com a lista, os ajustes, as condições e a revisão copiados e os valores do dia. A versão anterior não muda, e só pode haver um rascunho aberto por orçamento.

**Duplicar** cria outro orçamento, na versão 1, para comparar opções.

As duas ficam no bloco “Nova versão ou cópia”, com a escolha da lista: a deste orçamento, com as edições, ou refeita por um kit ativo. Orçamento gravado antes da lista de itens ganha a lista do kit padrão na cópia.

## Editor do rascunho

Fica em `src/pages/admin/DetalheDaProposta.tsx` e `src/components/admin/orcamento/`. Toda alteração é enviada à API, que devolve o orçamento recalculado, e a tela substitui o que mostra. Nenhum preço é calculado no navegador.

| Bloco | Componente | O que faz |
| --- | --- | --- |
| Resumo | `DetalheDaProposta.tsx` | Preço calculado, ajustes, valor final, validade e composição interna do preço (custo dos itens, margem e preço calculado). Botões de imprimir, excluir e enviar |
| Itens do orçamento | `ItensDoOrcamento.tsx` | A lista do orçamento, descrita abaixo |
| Revisão de premissas | `RevisaoDasPremissas.tsx` | Aproveitamento (70% a 85%), consumo na hora da geração (10% a 70%) e dados do telhado. Exige motivo, que fica no histórico. Campo vazio mantém o valor atual. Os itens do kit acompanham o novo dimensionamento |
| Descontos e acréscimos | `Ajustes.tsx` | Valor em reais ou percentual sobre o preço calculado. Descontos acima do limite da configuração exigem justificativa |
| Condições de pagamento | `Condicoes.tsx` | Escolhe uma forma ativa, com entrada, parcelas e carência dentro dos limites. A parcela vem da API (tabela Price), com a economia mensal menos a parcela. Um novo ajuste refaz as condições |
| Observações internas | `DetalheDaProposta.tsx` | Só a equipe vê |
| Histórico e versões | `HistoricoEVersoes.tsx` | Quem fez o quê, quando e por quê. Links para as outras versões |

O envio exige ao menos uma condição de pagamento e pede confirmação, porque depois dele o orçamento não muda. A exclusão do rascunho também pede confirmação (`BotaoComConfirmacao`).

### Itens do orçamento

O orçamento é uma lista de produtos do cadastro que nasce de um kit e depois é só dele. A tabela agrupa os itens por departamento, na ordem da lista (módulo e inversor primeiro), com origem, quantidade e unidade, custo unitário e custo. Embaixo, o custo dos itens. Os valores são de custo, para a equipe; o cliente vê o documento.

| Origem | Selo | Quantidade |
| --- | --- | --- |
| `kit` | “Do kit”, com a regra (“1 × por kWp”) | Sai da regra a cada cálculo e acompanha o sistema. O módulo segue o dimensionamento; o inversor é escolhido ao montar a lista e não muda sozinho |
| `manual` | “Manual” | A que a equipe informou. Não muda com o sistema |

| Ação | Efeito |
| --- | --- |
| Mudar a quantidade | O item passa a manual. Para fixar a quantidade de módulos, mude a do módulo |
| Trocar | Outro produto ativo do mesmo tipo, fora da lista. A quantidade fica a mesma, e o item passa a manual |
| Retirar | Sai da lista. A API não deixa a lista sem módulo ou sem inversor, e o motivo aparece na linha |
| Incluir produto | Qualquer produto ativo fora da lista, filtrado por departamento e agrupado pela categoria, com a quantidade. Entra como manual |
| Refazer por outro kit | Escolhe um kit ativo e refaz a lista, sem as edições. Pede confirmação |
| Voltar ao kit | Descarta as edições e refaz a lista pelo kit do orçamento. Pede confirmação |

- **Quantidade:** inteira, ou com até 2 casas no produto fracionável. A tela confere antes de enviar.
- **Avisos:** acima da tabela aparecem os que pedem conferir a lista, sem bloquear o orçamento: módulos de modelos diferentes, razão CC/CA abaixo de 1,00 ou acima de 1,40, ceifamento, inversores acima de 75 kW (fora da microgeração) e geração acima de 120% ou abaixo de 80% do que a conta consegue compensar. A mensagem vem pronta da API.
- **Produto inativo:** a linha avisa “inativo no cadastro: troque ou retire”, e qualquer recálculo (ajuste, condição, observações, envio) é recusado com a mesma mensagem, mostrada no bloco onde a ação foi feita (`mensagemGeral` lê `fields.itens`).

## Documento impresso

`DocumentoDoOrcamento.tsx` é o que o cliente recebe, impresso ou em PDF pelo botão de imprimir do navegador. As classes `print:hidden` escondem menu, editor, histórico e botões. No rascunho, um aviso identifica a prévia.

| Entra | Não entra |
| --- | --- |
| Dados do cliente, local e distribuidora | Custo dos itens, margem e composição interna do preço |
| Sistema, valor final, economia e retorno | Justificativas de ajustes e de revisões |
| Itens inclusos, por departamento, com quantidade e unidade | Observações internas |
| Ajustes, do preço calculado ao valor final | Histórico |
| Condições de pagamento | Alertas técnicos |
| “Estimado pelo simulador × este orçamento” | |
| Gráfico de consumo × geração | |
| Fio B da região, como no simulador | |
| Bandeira tarifária dos últimos 12 meses | |
| Premissas do cálculo | |

**Itens inclusos** vem de `documento`, pronto na API: nome, unidade, quantidade e, conforme a configuração, o valor de venda de cada item. Os valores somam o preço calculado (“Total dos itens”). Na opção “só no total”, a coluna de valor sai, e a linha final passa a “Valor do conjunto, com instalação”. Os ajustes vêm depois, até o valor final. O cartão do sistema conta os inversores da lista: com mais de um, diz “2 inversores, somando 10 kW”.

Antes de imprimir um documento novo, confira as quebras de página no PDF.

## Padrões de tela

- **Lista:** título com `Titulo`, filtros na URL, `EstadoDaCarga` para carregando e erro, `Tabela` e `Paginacao`.
- **Status:** `SeloDeStatus` usa ícone e texto, nunca só cor.
- **Ação perigosa:** `BotaoComConfirmacao` pede confirmação ao lado do botão, sem janela modal.
- **Erro:** no campo, quando a API indica qual e a tela tem o campo, ou em `Aviso` (`mensagemGeral(erro, camposDaTela)`), para todo o resto. Nenhum erro da API fica sem aparecer.
- **Erro inesperado:** uma falha ao montar a tela mostra `ErroDaPagina`, em português, com “Recarregar”.
- **Título da aba:** `useTituloDaPagina('Nome — Solar Gestão')`.

As peças ficam em `src/components/admin/Pecas.tsx`.
