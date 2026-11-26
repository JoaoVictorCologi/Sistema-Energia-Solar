// Rotas da área restrita. Toda rota exige sessão e o papel certo: equipe (admin, gestor, operador) ou gestão (admin, gestor).
import { Router } from 'express';
import {
  baixarDadosDoCliente, esquemaLimpezaDeSimulacoes, excluirClienteDoAdmin, limparSimulacoesDoAdmin, listarClientesDoAdmin, listarSimulacoesDoAdmin,
  obterCliente, obterPainel, obterSimulacao, preverLimpezaDoAdmin,
} from '../controllers/adminController.ts';
import {
  alterarCategoriaDoAdmin, alterarEquipamentoDoAdmin, alterarItemDoKit, alterarKitDoAdmin, criarCategoriaDoAdmin, criarEquipamento, criarKitDoAdmin,
  esquemaItemDoKit, esquemaMudancaDeCategoria, esquemaMudancaDeEquipamento, esquemaMudancaDeKit, esquemaMudancaDoItemDoKit, esquemaNovaCategoria,
  esquemaNovoEquipamento, esquemaNovoKit, incluirItemNoKit, listarEquipamentosDoAdmin, listarKitsDoAdmin, obterKit, obterMercadologico, removerItemDoKit,
} from '../controllers/cadastroController.ts';
import {
  criarForma, editarConfiguracao, editarForma, esquemaConfiguracao, esquemaMudancaDeForma, esquemaNovaForma, listarFormas, obterConfiguracao,
} from '../controllers/configuracoesController.ts';
import {
  alterarItem, alterarStatusDaProposta, criarProposta, duplicar, editarProposta, enviarOrcamento, esquemaAjuste, esquemaCondicao,
  esquemaEdicaoDoRascunho, esquemaItemDoOrcamento, esquemaMudancaDoItemDoOrcamento, esquemaNovaProposta, esquemaStatus, esquemaTrocaNaCopia, excluirAjuste, excluirCondicao,
  excluirRascunhoDaProposta, excluirItem, incluirAjuste, incluirCondicao, incluirItem, listarPropostasDoAdmin, refazerPeloKit, novaVersao, obterProposta,
} from '../controllers/propostasController.ts';
import {
  criarUsuario, editarUsuario, esquemaMudancaDeUsuario, esquemaNovaSenha, esquemaNovoUsuario, listarUsuarios, removerUsuario, trocarSenhaDoUsuario,
} from '../controllers/usuariosController.ts';
import { autenticar, exigirEquipe, exigirGestao } from '../middlewares/autenticar.ts';
import { validar } from '../middlewares/validar.ts';

export const rotasAdmin = Router();
const equipe = [autenticar, exigirEquipe];
const gestao = [autenticar, exigirGestao];

rotasAdmin.get('/admin/painel', ...equipe, obterPainel);
rotasAdmin.get('/admin/clientes', ...equipe, listarClientesDoAdmin);
rotasAdmin.get('/admin/clientes/:id', ...equipe, obterCliente);
// Pedidos do titular dos dados (LGPD): só a gestão atende.
rotasAdmin.get('/admin/clientes/:id/dados', ...gestao, baixarDadosDoCliente);
rotasAdmin.delete('/admin/clientes/:id', ...gestao, excluirClienteDoAdmin);
rotasAdmin.get('/admin/simulacoes', ...equipe, listarSimulacoesDoAdmin);
// Retenção: a gestão escolhe o prazo; a prévia diz quantas simulações sem pedido sairiam, antes de excluir.
rotasAdmin.get('/admin/simulacoes/limpeza', ...gestao, preverLimpezaDoAdmin);
rotasAdmin.post('/admin/simulacoes/limpeza', ...gestao, validar(esquemaLimpezaDeSimulacoes), limparSimulacoesDoAdmin);
// Depois da limpeza: senão "limpeza" seria lido como o código de uma simulação.
rotasAdmin.get('/admin/simulacoes/:codigo', ...equipe, obterSimulacao);

// O operador lê catálogo, configurações e formas para orçar; quem altera é a gestão.
rotasAdmin.get('/admin/equipamentos', ...equipe, listarEquipamentosDoAdmin);
rotasAdmin.post('/admin/equipamentos', ...gestao, validar(esquemaNovoEquipamento), criarEquipamento);
rotasAdmin.patch('/admin/equipamentos/:id', ...gestao, validar(esquemaMudancaDeEquipamento), alterarEquipamentoDoAdmin);
rotasAdmin.get('/admin/mercadologico', ...equipe, obterMercadologico);
rotasAdmin.post('/admin/mercadologico', ...gestao, validar(esquemaNovaCategoria), criarCategoriaDoAdmin);
rotasAdmin.patch('/admin/mercadologico/:id', ...gestao, validar(esquemaMudancaDeCategoria), alterarCategoriaDoAdmin);
rotasAdmin.get('/admin/kits', ...equipe, listarKitsDoAdmin);
rotasAdmin.get('/admin/kits/:id', ...equipe, obterKit);
rotasAdmin.post('/admin/kits', ...gestao, validar(esquemaNovoKit), criarKitDoAdmin);
rotasAdmin.patch('/admin/kits/:id', ...gestao, validar(esquemaMudancaDeKit), alterarKitDoAdmin);
rotasAdmin.post('/admin/kits/:id/itens', ...gestao, validar(esquemaItemDoKit), incluirItemNoKit);
rotasAdmin.patch('/admin/kits/:id/itens/:itemId', ...gestao, validar(esquemaMudancaDoItemDoKit), alterarItemDoKit);
rotasAdmin.delete('/admin/kits/:id/itens/:itemId', ...gestao, removerItemDoKit);
rotasAdmin.get('/admin/configuracoes-comerciais', ...equipe, obterConfiguracao);
rotasAdmin.patch('/admin/configuracoes-comerciais', ...gestao, validar(esquemaConfiguracao), editarConfiguracao);
rotasAdmin.get('/admin/formas-pagamento', ...equipe, listarFormas);
rotasAdmin.post('/admin/formas-pagamento', ...gestao, validar(esquemaNovaForma), criarForma);
rotasAdmin.patch('/admin/formas-pagamento/:id', ...gestao, validar(esquemaMudancaDeForma), editarForma);

rotasAdmin.get('/admin/usuarios', ...gestao, listarUsuarios);
rotasAdmin.post('/admin/usuarios', ...gestao, validar(esquemaNovoUsuario), criarUsuario);
rotasAdmin.patch('/admin/usuarios/:id', ...gestao, validar(esquemaMudancaDeUsuario), editarUsuario);
rotasAdmin.post('/admin/usuarios/:id/senha', ...gestao, validar(esquemaNovaSenha), trocarSenhaDoUsuario);
rotasAdmin.delete('/admin/usuarios/:id', ...gestao, removerUsuario);

rotasAdmin.get('/admin/propostas', ...equipe, listarPropostasDoAdmin);
rotasAdmin.post('/admin/propostas', ...equipe, validar(esquemaNovaProposta), criarProposta);
rotasAdmin.get('/admin/propostas/:id', ...equipe, obterProposta);
rotasAdmin.patch('/admin/propostas/:id', ...equipe, validar(esquemaEdicaoDoRascunho), editarProposta);
rotasAdmin.delete('/admin/propostas/:id', ...equipe, excluirRascunhoDaProposta);
rotasAdmin.post('/admin/propostas/:id/itens', ...equipe, validar(esquemaItemDoOrcamento), incluirItem);
rotasAdmin.patch('/admin/propostas/:id/itens/:itemId', ...equipe, validar(esquemaMudancaDoItemDoOrcamento), alterarItem);
rotasAdmin.delete('/admin/propostas/:id/itens/:itemId', ...equipe, excluirItem);
rotasAdmin.post('/admin/propostas/:id/voltar-ao-kit', ...equipe, refazerPeloKit);
rotasAdmin.post('/admin/propostas/:id/ajustes', ...equipe, validar(esquemaAjuste), incluirAjuste);
rotasAdmin.delete('/admin/propostas/:id/ajustes/:itemId', ...equipe, excluirAjuste);
rotasAdmin.post('/admin/propostas/:id/condicoes', ...equipe, validar(esquemaCondicao), incluirCondicao);
rotasAdmin.delete('/admin/propostas/:id/condicoes/:itemId', ...equipe, excluirCondicao);
rotasAdmin.post('/admin/propostas/:id/enviar', ...equipe, enviarOrcamento);
rotasAdmin.post('/admin/propostas/:id/nova-versao', ...equipe, validar(esquemaTrocaNaCopia), novaVersao);
rotasAdmin.post('/admin/propostas/:id/duplicar', ...equipe, validar(esquemaTrocaNaCopia), duplicar);
rotasAdmin.patch('/admin/propostas/:id/status', ...equipe, validar(esquemaStatus), alterarStatusDaProposta);
