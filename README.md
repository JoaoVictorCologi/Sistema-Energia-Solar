# Solar Gestão

Sistema web de energia solar com duas áreas:

- **Pública:** site institucional e simulador de economia pelas regras da Lei 14.300, em qualquer município do Brasil, com pedido de proposta.
- **Restrita:** a equipe atende os pedidos, monta e envia orçamentos e administra o catálogo, as condições comerciais, os usuários e as importações de dados.

Todo cálculo e todo preço ficam no backend; o site coleta os dados e mostra o resultado.

O site institucional anterior (Next.js) está na branch `legado/site-don-energy`.

## Estrutura

| Pasta | O que tem | Documentação |
| --- | --- | --- |
| `backend/` | API REST em Node 22, Express, TypeScript, Knex e PostgreSQL, com o motor de cálculo e as importações agendadas | [backend/docs](backend/docs/README.md) |
| `frontend/` | Site e área restrita em React, Vite, TypeScript e Tailwind CSS | [frontend/docs](frontend/docs/README.md) |
| `render.yaml` | Publicação no Render: banco PostgreSQL e um serviço com a API e o site | [Implantação](backend/docs/implantacao.md) |

## Como rodar

Pré-requisitos: Node 22.18 ou mais novo (versão em `.nvmrc`) e PostgreSQL 16 ou mais novo, com um banco criado ([como criar](backend/docs/instalacao.md#1-banco-de-dados)).

### 1. Backend

```
cd backend
cp .env.example .env      # preencha DATABASE_URL e JWT_SECRET (gere com: openssl rand -hex 32)
npm install
npm run db:migrate
```

### 2. Dados de referência

Sem eles a API sobe, mas o simulador não calcula. Rode uma vez, nesta ordem, porque cada passo depende do anterior:

```
npm run carregar-municipios                 # municípios do IBGE
npm run carregar-atlas -- <csv do Atlas>    # irradiação de cada município
npm run importar -- aneel-distribuidoras    # distribuidora de cada município
npm run importar -- aneel-tarifas           # tarifas e Fio B
npm run importar -- bcb-indicadores         # IPCA e Selic
npm run importar -- aneel-bandeiras         # bandeira tarifária de cada mês
```

O CSV do Atlas Brasileiro de Energia Solar é baixado à mão ([como obter](backend/docs/integracoes-e-importacoes.md#atlas-brasileiro-de-energia-solar)). Depois da primeira carga, as importações rodam sozinhas enquanto o servidor está no ar, e as atrasadas rodam quando ele liga.

### 3. Primeiro acesso

```
npm run criar-admin       # conta da TI: pede nome, e-mail e senha
npm run dev               # API em http://localhost:3333 (teste: /api/health)
```

O admin cria os gestores, e os gestores criam os operadores, pela área restrita. Para ter clientes, simulações e orçamentos fictícios, rode `npm run dados-demo`.

### 4. Frontend

Em outro terminal:

```
cd frontend
npm install
npm run dev               # site em http://localhost:5173; área restrita em /admin
```

O Vite repassa as chamadas de `/api` ao backend, então site e API ficam na mesma origem, e o cookie de sessão funciona sem configuração.

## Testes

| Onde | Comando | O que confere |
| --- | --- | --- |
| backend | `npm test` | Testes de unidade, sem banco nem internet |
| backend | `npm run test:integracao` | Fluxos completos num PostgreSQL de verdade, num banco só para testes ([como preparar](backend/docs/testes.md#testes-no-banco-real)) |
| backend e frontend | `npm run build` | Tipos e build |
| frontend | Roteiro no navegador | [Testes manuais](frontend/docs/testes-manuais.md) |

A coleção do Insomnia com os fluxos completos da API fica em `backend/docs/insomnia` ([como usar](backend/docs/testes.md#testes-da-api-com-o-insomnia)).

## Publicação

O `render.yaml` cria o banco e um serviço web que entrega a API em `/api` e o site no resto, na mesma origem. O passo a passo, o backup e os limites do plano gratuito estão em [Implantação](backend/docs/implantacao.md).
