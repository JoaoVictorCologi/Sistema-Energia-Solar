# Testes manuais

O frontend não tem testes automatizados. O build confere os tipos, e este roteiro confere o comportamento no navegador. Os valores em reais dependem das tarifas importadas e das configurações do banco, então o roteiro compara resultados em vez de fixar números.

Os testes criam simulações, clientes e orçamentos. Rode-os em um banco de desenvolvimento, nunca em produção.

## Preparação

Na primeira vez, prepare o banco a partir da pasta `backend`:

```
npm run db:migrate
npm run carregar-municipios
npm run carregar-atlas -- <caminho do CSV do Atlas>
npm run importar -- aneel-distribuidoras
npm run importar -- aneel-tarifas
npm run importar -- bcb-indicadores
npm run importar -- aneel-bandeiras
npm run criar-admin
npm run dados-demo
```

- O CSV de irradiação (`tilted_latitude_means_sedes-munic.csv`) vem do Atlas Brasileiro de Energia Solar e é baixado à mão, porque não fica no repositório.
- `npm run dados-demo` é opcional: cria catálogo, clientes, simulações e orçamentos fictícios.

Depois, suba os dois serviços, cada um no seu terminal:

```
cd backend
npm run dev

cd frontend
npm run dev
```

- Crie um gestor e um operador em Usuários para conferir os papéis.
- Deixe o console do navegador aberto: nenhuma tela pode gerar erro nele.

CEPs úteis: `13730-250` (Mococa, uma distribuidora), `01310-100` (São Paulo, duas distribuidoras) e `00000-000` (inexistente).

## Site público

| Ação | Resultado esperado |
| --- | --- |
| Navegar pelo menu | Início, Soluções, Projetos, Simulador e Contato abrem sem erro |
| Rolar a página inicial | O cabeçalho começa transparente e fica sólido após a rolagem |
| Abrir uma rota inexistente | Página “não encontrada” |
| Clicar em exibir o mapa, no Contato | O mapa só carrega depois do clique |
| Enviar o formulário de contato | Abre o WhatsApp com a mensagem montada |
| Abrir o menu no celular | Abre, navega e fecha pelo teclado e pelo toque |

## Simulador: formulário

| Ação | Resultado esperado |
| --- | --- |
| Abrir `/simulador` | Só “Residencial” vem marcado |
| Clicar em “Ver minha economia” sem responder | Leva ao primeiro campo pendente e marca os demais |
| Responder uma pergunta depois disso | O aviso daquela pergunta some na hora |
| CEP `00000-000` | Mensagem de CEP não encontrado, sem ir ao resultado |
| CEP `01310-100` | Mostra as duas distribuidoras, com a mais comum marcada |
| Ver o campo “De que mês é essa conta?” | Fica junto do valor da conta, opcional, com o mês atual e os 12 anteriores |
| Preencher o valor da conta e o mês | O pedido leva `conta.mesReferencia`; na área restrita, a “Última conta” mostra o mês |
| Abrir “Tenho o consumo dos últimos 12 meses” sem o mês | Pede para escolher o mês acima; os campos só aparecem depois da escolha |
| Escolher o mês da conta | O primeiro campo é esse mês, “(mês da conta)”, já com o consumo informado acima, e os seguintes voltam mês a mês |
| Mudar o primeiro campo do histórico | O consumo da última conta muda junto, e vice-versa |
| Preencher parte dos 12 meses | Aponta os meses que faltam e abre o bloco |
| Preencher os meses e voltar o mês da conta para “Não sei” | Os campos somem e os valores são apagados: escolher o mês de novo mostra os campos vazios, e a simulação segue sem o histórico |
| Informar a iluminação pública sem o valor da conta | Pede o valor da conta |
| Escolher uma direção e as horas de sol | Os desenhos acompanham a escolha |

## Simulador: resultado

| Ação | Resultado esperado |
| --- | --- |
| Marcar “Não sei” em tudo | O bloco “Uma simulação, não um orçamento” diz que menos informações dão menor precisão e convida ao orçamento sem compromisso; a conta aparece como “Hoje” |
| Informar conta, 12 meses, horário e telhado | O bloco diz que, mesmo com todas as respostas, o resultado é uma simulação; não há aviso laranja de estimativa |
| Procurar premissas, tarifa, TIR ou VPL no resultado | Não aparecem. “Sistema indicado” mostra só o número de módulos |
| Escolher “Financiado” em “Como prefere pagar?” | O resultado não mostra parcela nem prazo; o investimento estimado diz que o valor final e as condições de pagamento vêm no orçamento |
| Ver o bloco do Fio B | Explica a cobrança, mostra o percentual do ano da ligação e a transição até 2029. Com o Fio B publicado, mostra também o valor por kWh compensado e a média por mês |
| Ler a nota da comparação das contas | Uma frase diz quanto a bandeira tarifária média dos últimos 12 meses soma por mês na conta sem solar; não há bloco da bandeira no resultado |
| Clicar em “Pedir orçamento sem compromisso” | Leva ao formulário do pedido de proposta |
| Procurar “calibração” na tela do resultado | Não aparece |
| Informar valor e consumo reais da conta | A conta “Hoje” reflete o valor informado menos a iluminação pública (podendo diferir se a bandeira do mês da conta diferir da média de 12 meses); na área restrita (detalhe da simulação), a tarifa aparece marcada como informada |
| Informar uma conta absurda (R$ 50 para 400 kWh) | Valores ignorados, com o aviso de conta fora do esperado |
| Informar aumento de 150 kWh | Texto, alerta e gráfico mostram a soma, e “Hoje” vira “Sem solar, com o aumento previsto” |
| Simular ligação trifásica com consumo baixo (ex.: 400 kWh) | Mostra cobertura abaixo de 100% e o alerta explicando o limite pela taxa mínima da ligação |
| Simular consumo muito alto (ex.: 20.000 kWh) | Mostra o alerta de que o sistema passa de 75 kW (limite da microgeração) |
| Comparar telhado ao sul com pouco sol e telhado ao norte | O primeiro indica mais módulos e retorno mais longo. Com menos de 4 horas de sol, recomenda visita técnica |
| Informar área de 5 m² | Avisa da área insuficiente e mostra a cobertura abaixo de 100% |
| Marcar “Já tem solar” e não informar a data | Pede a data do pedido de ligação, aceitando uma aproximada |
| Informar iluminação pública de R$ 20.000 numa conta de R$ 30.000 | Aponta o limite de R$ 10.000 |
| Preencher os 12 meses com o mês da conta em 0 kWh, sem o valor da conta | Aceita: a média dos 12 meses vira o consumo |
| Marcar “Já tem solar” com pedido de ligação até 07/01/2023 | A ajuda diz que o sistema novo entra na regra atual; o resultado mostra o bloco do Fio B completo e o aviso de que a ampliação segue a regra atual |
| Marcar a inclinação “Plano ou quase plano” | A pergunta da direção some, com uma linha explicando; o pedido vai com `plano` nas duas |
| Voltar a inclinação para “Inclinação comum” | A pergunta da direção volta sem resposta e é obrigatória de novo |
| Preencher os 12 meses | Na área restrita, as respostas mostram o consumo do mês da conta para trás, com os mesmos valores digitados, e o detalhe da simulação marca o consumo como informado, “Mês a mês” |
| Abrir “Ver mês a mês” e “Ver ano a ano” | Tabelas com os mesmos números dos gráficos |

## Simulador: navegação

| Ação | Resultado esperado |
| --- | --- |
| Voltar pelo navegador a partir do resultado | Formulário com as respostas |
| Recarregar o resultado | Continua igual |
| “Revisar minhas respostas” | Formulário preenchido, com o link para voltar sem mudar nada |
| “Simulador” no menu, com o formulário preenchido | Recomeça do zero |
| Abrir `/simulador/resultado` em outra aba | Vai para o formulário |

## Pedido de proposta

| Ação | Resultado esperado |
| --- | --- |
| Enviar vazio | Marca nome, e-mail, telefone e aceite |
| Informar o número sem a rua | Pede a rua |
| Enviar sem a autorização de calibração | O pedido segue normalmente |
| Enviar completo | Mostra a confirmação, e o cliente aparece na área restrita com endereço, preferências e respostas |
| Enviar de novo a mesma simulação | Informa que o pedido já foi feito |

## Login e papéis

| Ação | Resultado esperado |
| --- | --- |
| Abrir `/admin` sem sessão | Vai ao login e, depois de entrar, volta à página pedida |
| Entrar com senha errada | Mensagem genérica, sem indicar qual dado errou |
| Entrar como operador | Menu sem Produtos, Kits, Mercadológico, Configurações, Usuários e Importações |
| Operador abrir `/admin/usuarios` pela URL | “Sem permissão”, dizendo que a tela é da gestão |
| Gestor abrir `/admin/importacoes` pela URL | “Sem permissão”, dizendo que a tela é só do administrador |
| Reativar no Mercadológico uma categoria cujo pai está inativo | A recusa aparece junto da categoria |
| Em Usuários, “Salvar alterações” sem mudar nada | Aviso explicando que nada mudou |
| Entrar como gestor | Menu sem Importações. Não vê a conta do admin e só cria operadores |
| Entrar como admin | Menu completo. Pode criar gestor |
| Excluir um usuário com a sessão dele aberta | A próxima ação dele falha, e ele não consegue mais entrar |

## Minha conta

| Ação | Resultado esperado |
| --- | --- |
| Abrir “Minha conta” com cada papel | O item aparece no fim do menu para operador, gestor e admin |
| Informar a senha atual errada | O erro aparece no campo da senha atual |
| Nova senha curta, igual à atual ou com confirmação diferente | O erro aparece no campo correspondente |
| Trocar a senha | Avisa que as outras sessões foram encerradas, e esta continua aberta |
| Usar outra sessão aberta da mesma conta | A próxima ação falha, e é preciso entrar de novo |
| Errar a senha atual 6 vezes em 15 minutos | Mostra o aviso do limite de tentativas |

## Usuários

| Ação | Resultado esperado |
| --- | --- |
| Abrir a própria linha | Sem redefinição de senha: mostra o link para Minha conta |
| Gestor muda o próprio nome ou e-mail | O cabeçalho e Minha conta mostram o valor novo sem recarregar a página |
| Redefinir a senha de outra pessoa | Avisa que as sessões abertas dela foram encerradas |
| Admin abrir a própria linha | Diz que a conta da TI não muda por aqui e mostra o link para Minha conta |

## Atendimento

| Ação | Resultado esperado |
| --- | --- |
| Clicar nos números do painel | Abrem as listas já filtradas |
| Filtrar simulações por cidade, período e pedido | A URL guarda os filtros, e a lista respeita todos |
| Abrir um cliente | Mostra endereço, preferências, respostas de cada simulação e orçamentos |
| Abrir um cliente como operador | Não mostra o bloco “Dados do titular” |
| Clicar na data de uma simulação, na lista | Abre o detalhe, com premissas (inclusive a bandeira média), TIR, VPL, todos os alertas, o Fio B, a bandeira mês a mês e as respostas. Com pedido, o nome do cliente leva ao cadastro |
| “Ver o cálculo completo”, no detalhe do cliente | Abre o mesmo detalhe |
| Abrir `/admin/simulacoes/` com um UUID inexistente | Mostra que a simulação não foi encontrada |
| Exportar dados (gestão) | Baixa `dados-do-cliente-<id>.json` com cadastro, simulações e todos os orçamentos, em todas as versões, com itens (quantidade e unidade) e condições e sem a composição interna do preço |
| Excluir dados (gestão) | Abre a confirmação com as quantidades e a opção de exportar antes; Esc ou Cancelar fecham sem excluir |
| Com o backend desligado, clicar em “Exportar antes” na confirmação | O erro aparece dentro do diálogo |
| Confirmar a exclusão | Volta à lista de clientes; o cliente, as simulações e os orçamentos dele somem, inclusive dos totais do painel |
| Abrir Simulações como operador | Não mostra o bloco de limpeza |
| Limpeza com 10 ou 4.000 dias (gestão) | Aponta a faixa de 30 a 3.650 dias |
| Limpeza com 90 dias: ver quantas sairiam | Mostra “N simulações criadas antes de dd/mm/aaaa serão excluídas”, sem apagar nada |
| Confirmar a limpeza | Informa quantas saíram e recarrega a lista; simulações com pedido continuam |

## Orçamento

Comece em um cliente: “Criar orçamento”.

| Ação | Resultado esperado |
| --- | --- |
| Abrir “Criar orçamento” | Pede só o kit: os ativos, com o padrão marcado e primeiro |
| Criar o orçamento | Abre em rascunho, com a lista do kit agrupada por departamento e “Enviar” desligado até haver uma condição |
| Revisar uma premissa sem motivo | Pede o motivo |
| Informar aproveitamento de 95% | Mostra a faixa permitida |
| Revisar com motivo | Recalcula, marca a premissa como revisada e registra o motivo no histórico |
| Incluir desconto dentro do limite | O valor final cai, sem pedir justificativa |
| Somar descontos acima do limite | Pede justificativa |
| Incluir acréscimo em reais | O valor final sobe |
| Incluir condição com parcelas fora do limite | Aponta o limite da forma |
| Incluir condição válida | Mostra entrada, parcela, total e economia menos a parcela |
| Enviar | Pede confirmação; depois, o editor some e o orçamento abre só para leitura |
| Criar nova versão com “A deste orçamento” | Rascunho na versão seguinte, com a lista, os ajustes e as condições copiados. A anterior não muda |
| Criar nova versão refeita por outro kit | O rascunho nasce com a lista do kit escolhido, sem as edições |
| Criar outra versão com um rascunho aberto | Informa que já existe rascunho |
| Marcar como aceita | O status muda e o painel soma o valor |
| Abrir um orçamento vencido | Não oferece “aceita” e sugere nova versão |
| Excluir um rascunho | Pede confirmação e volta à lista |

## Itens do orçamento

No rascunho, bloco “Itens do orçamento”.

| Ação | Resultado esperado |
| --- | --- |
| Abrir o rascunho | Itens com selo “Do kit” e a regra (“1 × por kWp”); o inversor diz “escolhido ao montar a lista”. Embaixo, o custo dos itens |
| Mudar a quantidade de módulos para 2,5 | “Este produto vai em quantidade inteira”, sem enviar |
| Mudar a quantidade de módulos para 10 | O módulo vira “Manual”; estrutura por módulo e mão de obra por kWp acompanham; aparecem os avisos de razão CC/CA e de geração acima do consumo |
| Incluir um produto fracionável (cabo em metro) com 12,5 | Entra como manual, no departamento dele, com “12,50 m” |
| Retirar o único inversor | Recusa na linha: o orçamento precisa de um módulo e um inversor |
| Trocar o módulo por outro | Só oferece módulos ativos fora da lista; a quantidade fica, e o item passa a manual |
| “Voltar ao kit” e confirmar | A lista volta à do kit, sem as edições |
| Escolher outro kit e “Trocar o kit” | Pede confirmação e refaz a lista pelo kit novo; o texto do bloco cita o kit |
| Desativar no cadastro um produto que está no rascunho e salvar as observações | A linha mostra “inativo no cadastro” e o aviso pede para trocar ou retirar; retirar resolve |
| Ver o histórico | Registra inclusão, alteração, remoção, troca de kit e volta ao kit |

## Produtos, kits e mercadológico

Entre como gestor ou admin.

| Ação | Resultado esperado |
| --- | --- |
| Clicar em “Cadastrar” com o formulário vazio | Pede nome, categoria e preço de custo, cada um no seu campo |
| Cadastrar um módulo sem potência | Pede a potência |
| Cadastrar um material em metro, com múltiplo de 50 e uma especificação | Aparece na lista com o preço por metro (“R$ 6,50/m”) e a categoria “Departamento › Categoria” |
| Cadastrar mão de obra em “h”, fracionável | Aparece como “Mão de obra”, com o preço por hora |
| Cadastrar sem unidade | Pede a unidade |
| Escolher módulo ou inversor | Unidade e “Fracionável” somem: os dois vão em unidades inteiras |
| Filtrar por tipo e departamento e buscar pelo código | A URL guarda os filtros, e a lista respeita todos |
| Abrir um produto, mudar o preço e salvar | O valor novo aparece no resumo da linha |
| Desativar o único módulo do kit padrão | Recusa, explicando que o kit padrão precisa dele |
| Em Mercadológico, criar um departamento e uma categoria dentro dele, renomear e desativar | A árvore mostra cada mudança; a desativada fica “(inativa)” |
| Criar subcategoria numa categoria que tem produtos | Recusa, com a mensagem junto da categoria |
| Abrir o kit padrão | Módulo e inversores, do menor para o maior, e os materiais, serviços e mão de obra com a regra de quantidade e o preço por unidade |
| Incluir um material com fator 2 por kWp e depois mudar para 3 | A linha mostra a regra nova |
| Remover o módulo do kit padrão | Recusa: o padrão precisa de um módulo e um inversor ativos |
| Criar um kit | Abre o detalhe vazio, com “Tornar padrão do simulador” desligado |
| Incluir um módulo e um inversor e tornar padrão | Vira o padrão, e o kit anterior deixa de ser |
| Fazer uma simulação e abrir o detalhe dela | A composição do investimento lista os itens do kit padrão, o custo, a margem e o total que o visitante viu |

## Impressão

Imprima um orçamento enviado com desconto e financiamento, ou salve em PDF.

- Saem menu, botões, editor, histórico e alertas.
- Entram os itens inclusos por departamento, valor final, ajustes, condições, “Estimado pelo simulador × este orçamento”, o Fio B da região e a bandeira tarifária, com as cores das barras.
- Não aparecem custo, margem, justificativas nem observações internas.
- Com a mão de obra “como item”, ela aparece na lista com valor; “embutida nos itens”, some e os outros valores sobem; “só no total”, a coluna de valor sai e a última linha é “Valor do conjunto, com instalação”. Nos três casos, o total dos itens e o valor final são os mesmos.
- A logo sai sobre a faixa azul.
- As quebras de página não cortam tabelas nem gráficos.

## Configurações e cadastros

| Ação | Resultado esperado |
| --- | --- |
| Mudar a margem | O próximo cálculo de rascunho usa o valor novo; um orçamento enviado não muda |
| Ativar financiamento sem taxa | Pede a taxa |
| Ativar financiamento com taxa | Aparece nos orçamentos; o resultado do simulador continua sem parcela |
| Salvar a configuração comercial | Salva sem erro; não há custo de referência nem instalação por kWp |
| Em Condições, escolher uma forma com carência, informar a carência e trocar para uma sem carência | Os campos voltam vazios, e a condição é incluída sem carência |
| Mudar “Mão de obra no documento do cliente” | O próximo cálculo do rascunho mostra a lista do jeito escolhido; o valor final não muda |
| Criar usuário com senha curta | Mostra o erro no campo |
| Criar usuário com e-mail de um usuário excluído | Informa que o e-mail já foi usado |
| Abrir Importações (admin) | Lista tarifas, indicadores, distribuidoras e bandeiras, cada uma com a agenda e a última execução |
| Rodar “Atualizar agora” em Importações (admin) | Mostra o andamento e, ao final, o resultado |

## Em todas as telas

- Sem rolagem lateral em 360 px, 390 px e 1280 px.
- Dá para usar só com o teclado, com o foco sempre visível.
- Sem erros no console.
- Título da aba correto.
