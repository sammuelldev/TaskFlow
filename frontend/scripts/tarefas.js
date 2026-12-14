import { auth, sessaoPronta, observar, sair } from './sessao.js';
import { apiBase } from './config.js';

await sessaoPronta;
const usuario = auth.currentUser;
if (!usuario) location.replace('../index.html');

const $ = seletor => document.querySelector(seletor);
const lista = $('#lista');
const historicoLista = $('#historico-lista');
const cadastro = $('#cadastro');
const exclusao = $('#exclusao');
const formulario = $('#formulario');
const busca = $('#busca');
const ordem = $('#ordem');
const prioridadeFiltro = $('#filtro-prioridade');
const categoriaFiltro = $('#filtro-categoria');
const categoriaSelect = $('#categoria');
const categoriaPersonalizada = $('#categoria-personalizada');
const dataCurta = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' });
const dataPrazo = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'UTC' });
const dataCompleta = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeStyle: 'short' });
const prioridades = { alta: 'Alta', media: 'Média', baixa: 'Baixa' };
const categorias = { faculdade: 'Faculdade', trabalho: 'Trabalho', pessoal: 'Pessoal', estudos: 'Estudos', outros: 'Outros' };

let tarefas = [];
let filtro = 'todas';
let selecionada = null;
let emEdicao = null;
let ocupada = false;
let carregada = false;
let avisoTimer;
let sincronizacao;
let tema = localStorage.getItem('taskflow-tema') === 'escuro' ? 'escuro' : 'claro';

function aplicarTema() {
  document.documentElement.dataset.tema = tema;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', tema === 'escuro' ? '#1c211e' : '#f7f4ed');
  const botao = $('#tema');
  botao.querySelector('svg use').setAttribute('href', tema === 'escuro' ? '#sun' : '#moon');
  botao.querySelector('span').textContent = tema === 'escuro' ? 'Modo claro' : 'Modo escuro';
  botao.setAttribute('aria-label', tema === 'escuro' ? 'Ativar modo claro' : 'Ativar modo escuro');
}
aplicarTema();

function avisar(texto) {
  clearTimeout(avisoTimer);
  $('#feedback').textContent = texto;
  avisoTimer = setTimeout(() => { $('#feedback').textContent = ''; }, 5500);
}

function diaLocal(data = new Date()) {
  return [data.getFullYear(), String(data.getMonth() + 1).padStart(2, '0'), String(data.getDate()).padStart(2, '0')].join('-');
}

function amanhaLocal() {
  const data = new Date();
  data.setDate(data.getDate() + 1);
  return diaLocal(data);
}

function emAtraso(tarefa, hoje = diaLocal()) {
  return !tarefa.concluida && Boolean(tarefa.prazo) && tarefa.prazo < hoje;
}

function normalizar(texto = '') {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

function nomeCategoria(valor) {
  return categorias[valor] || valor.charAt(0).toUpperCase() + valor.slice(1);
}

function formatarData(valor, formato = dataCompleta) {
  if (!valor) return 'Não informada';
  const data = valor.length === 10 ? new Date(valor + 'T00:00:00Z') : new Date(valor);
  return Number.isNaN(data.getTime()) ? 'Não informada' : formato.format(data);
}

function bloquear(valor) {
  ocupada = valor;
  for (const controle of document.querySelectorAll('.toggle,.icon,dialog button,#formulario input,#formulario textarea,#formulario select,#recarregar')) {
    controle.disabled = valor;
  }
  $('#nova').disabled = valor || !carregada;
  busca.disabled = prioridadeFiltro.disabled = categoriaFiltro.disabled = ordem.disabled = valor || !carregada;
  $('#exportar').disabled = valor || !carregada || !tarefas.length;
}

async function requisitar(caminho = '', metodo = 'GET', dados) {
  let resposta;
  try {
    const token = await usuario.getIdToken();
    resposta = await fetch(apiBase + '/api/tarefas' + caminho, {
      method: metodo,
      headers: { Authorization: 'Bearer ' + token, ...(dados ? { 'Content-Type': 'application/json' } : {}) },
      body: dados ? JSON.stringify(dados) : undefined
    });
  } catch {
    throw new Error('Sem conexão com o servidor. Confira se ele está em execução.');
  }
  if (!resposta.ok) {
    const detalhe = await resposta.json().catch(() => ({}));
    throw new Error(detalhe.erro || 'Falha na requisição. Tente novamente.');
  }
  return resposta.status === 204 ? null : resposta.json();
}

function atualizarCategorias() {
  const valorAtual = categoriaFiltro.value;
  const valores = [...new Set(tarefas.map(tarefa => tarefa.categoria || 'outros'))]
    .sort((a, b) => nomeCategoria(a).localeCompare(nomeCategoria(b), 'pt-BR'));
  categoriaFiltro.replaceChildren(new Option('Todas as categorias', 'todas'));
  for (const valor of valores) categoriaFiltro.append(new Option(nomeCategoria(valor), valor));
  categoriaFiltro.value = valores.includes(valorAtual) ? valorAtual : 'todas';
}

function compararTarefas(a, b) {
  if (ordem.value === 'antigas') return new Date(a.criadaEm || 0) - new Date(b.criadaEm || 0);
  if (ordem.value === 'prioridade') {
    const pesos = { alta: 0, media: 1, baixa: 2 };
    return (pesos[a.prioridade] ?? 1) - (pesos[b.prioridade] ?? 1)
      || new Date(b.criadaEm || 0) - new Date(a.criadaEm || 0);
  }
  if (ordem.value === 'prazo') {
    const prazoA = a.prazo || '9999-12-31';
    const prazoB = b.prazo || '9999-12-31';
    return Number(a.concluida) - Number(b.concluida)
      || prazoA.localeCompare(prazoB)
      || new Date(b.criadaEm || 0) - new Date(a.criadaEm || 0);
  }
  return new Date(b.criadaEm || 0) - new Date(a.criadaEm || 0);
}

function atualizarDashboard() {
  const total = tarefas.length;
  const feitas = tarefas.filter(tarefa => tarefa.concluida).length;
  const pendentes = total - feitas;
  const atrasadas = tarefas.filter(tarefa => emAtraso(tarefa)).length;
  const percentual = total ? Math.round(feitas / total * 100) : 0;
  $('#dashboard-total').textContent = total;
  $('#dashboard-feitas').textContent = feitas;
  $('#dashboard-pendentes').textContent = pendentes;
  $('#dashboard-atrasadas').textContent = atrasadas;
  $('#percentual').textContent = percentual + '%';
  $('#feitas').textContent = feitas;
  $('#total').textContent = total;
  $('#progresso').max = total || 1;
  $('#progresso').value = feitas;
  $('#contagem').textContent = [
    total + (total === 1 ? ' tarefa' : ' tarefas'),
    pendentes + (pendentes === 1 ? ' pendente' : ' pendentes'),
    feitas + (feitas === 1 ? ' concluída' : ' concluídas')
  ].join(' · ');

  let ritmo = 'Adicione a primeira tarefa para começar.';
  if (total && feitas === total) ritmo = 'Tudo concluído por aqui.';
  else if (total && !feitas) ritmo = 'Sua primeira conclusão vem aí.';
  else if (feitas * 2 === total) ritmo = 'Metade do caminho percorrido.';
  else if (feitas) ritmo = percentual + '% das tarefas concluídas.';
  $('#ritmo-texto').textContent = ritmo;
}

function tarefasFiltradas() {
  const termo = normalizar(busca.value);
  return tarefas.filter(tarefa => {
    if (filtro === 'atrasadas' && !emAtraso(tarefa)) return false;
    if (filtro === 'pendentes' && tarefa.concluida) return false;
    if (filtro === 'concluidas' && !tarefa.concluida) return false;
    if (prioridadeFiltro.value !== 'todas' && (tarefa.prioridade || 'media') !== prioridadeFiltro.value) return false;
    if (categoriaFiltro.value !== 'todas' && (tarefa.categoria || 'outros') !== categoriaFiltro.value) return false;
    return !termo || normalizar(tarefa.titulo).includes(termo) || normalizar(tarefa.descricao).includes(termo);
  }).sort(compararTarefas);
}

function criarLinha(tarefa, historico = false) {
  const linha = $('#linha').content.firstElementChild.cloneNode(true);
  linha.dataset.id = tarefa.id;
  linha.classList.toggle('done', tarefa.concluida);
  linha.classList.toggle('history-row', historico);
  const check = linha.querySelector('.toggle');
  check.checked = tarefa.concluida;
  check.setAttribute('aria-label', (tarefa.concluida ? 'Reabrir ' : 'Concluir ') + tarefa.titulo);
  linha.querySelector('strong').textContent = tarefa.titulo;
  const descricao = linha.querySelector('.task-copy p');
  descricao.textContent = tarefa.descricao || '';
  descricao.hidden = !tarefa.descricao;

  const criada = linha.querySelector('.created time');
  criada.textContent = tarefa.criadaEm ? dataCurta.format(new Date(tarefa.criadaEm)) : 'sem data';
  criada.dateTime = tarefa.criadaEm || '';
  criada.title = tarefa.criadaEm ? 'Criada em ' + dataCompleta.format(new Date(tarefa.criadaEm)) : 'Data de criação não informada';

  const categoria = linha.querySelector('.category');
  categoria.hidden = false;
  categoria.textContent = nomeCategoria(tarefa.categoria || 'outros');
  const prioridade = linha.querySelector('.priority');
  prioridade.className = 'priority ' + (tarefa.prioridade || 'media');
  prioridade.textContent = prioridades[tarefa.prioridade] || 'Média';

  if (tarefa.prazo) {
    const prazo = linha.querySelector('.deadline');
    prazo.hidden = false;
    const dia = prazo.querySelector('time');
    dia.dateTime = tarefa.prazo;
    dia.textContent = tarefa.prazo === diaLocal() ? 'Prazo: Hoje'
      : tarefa.prazo === amanhaLocal() ? 'Prazo: Amanhã'
        : 'Prazo: ' + dataPrazo.format(new Date(tarefa.prazo + 'T00:00:00Z'));
    prazo.querySelector('small').hidden = !emAtraso(tarefa);
  }
  linha.querySelector('.pill').textContent = tarefa.concluida ? 'Concluída' : 'Pendente';
  const concluidaEm = linha.querySelector('.completed-at');
  concluidaEm.hidden = !historico;
  if (historico) concluidaEm.textContent = 'Concluída em ' + formatarData(tarefa.concluidaEm);
  const remover = linha.querySelector('.remove');
  remover.title = 'Excluir ' + tarefa.titulo;
  remover.setAttribute('aria-label', remover.title);
  return linha;
}

function mostrarEstado(titulo, texto, repetir = false) {
  $('#estado').hidden = false;
  $('#estado-titulo').textContent = titulo;
  $('#estado-texto').textContent = texto;
  $('#recarregar').hidden = !repetir;
}

function desenhar() {
  atualizarCategorias();
  atualizarDashboard();
  const visiveis = tarefasFiltradas();
  lista.replaceChildren(...visiveis.map(tarefa => criarLinha(tarefa)));
  $('#estado').hidden = true;
  if (!tarefas.length) mostrarEstado('Sua lista está vazia', 'Use “Nova tarefa” para adicionar a primeira.');
  else if (!visiveis.length) {
    const mensagem = busca.value ? ['Nenhuma tarefa encontrada', 'Tente outro termo ou selecione outro filtro.']
      : filtro === 'atrasadas' ? ['Nenhuma tarefa em atraso', 'As tarefas pendentes com prazo vencido aparecem aqui.']
        : filtro === 'pendentes' ? ['Nenhuma tarefa pendente', 'Todas as suas tarefas foram concluídas.']
          : filtro === 'concluidas' ? ['Nenhuma tarefa concluída', 'Marque uma tarefa na lista para vê-la aqui.']
            : ['Nenhuma tarefa corresponde aos filtros', 'Ajuste a busca ou os filtros para continuar.'];
    mostrarEstado(...mensagem);
  }

  const concluidas = tarefas.filter(tarefa => tarefa.concluida)
    .sort((a, b) => new Date(b.concluidaEm || b.criadaEm || 0) - new Date(a.concluidaEm || a.criadaEm || 0));
  $('#historico-resumo').textContent = concluidas.length
    ? concluidas.length + (concluidas.length === 1 ? ' tarefa concluída' : ' tarefas concluídas')
    : '';
  $('#historico-vazio').hidden = Boolean(concluidas.length);
  historicoLista.replaceChildren(...concluidas.map(tarefa => criarLinha(tarefa, true)));
  bloquear(false);
}

async function carregar() {
  bloquear(true);
  try {
    tarefas = await requisitar();
    carregada = true;
    desenhar();
  } catch (erro) {
    carregada = false;
    lista.replaceChildren();
    $('#contagem').textContent = 'Lista indisponível';
    $('#ritmo-texto').textContent = 'Aguardando a lista de tarefas.';
    mostrarEstado('Não foi possível carregar as tarefas', erro.message, true);
    bloquear(false);
  }
}

async function iniciarSincronizacao() {
  if (sincronizacao || !usuario) return;
  sincronizacao = new AbortController();
  const { signal } = sincronizacao;
  while (!signal.aborted) {
    try {
      const token = await usuario.getIdToken();
      const resposta = await fetch(apiBase + '/api/tarefas/stream', { headers: { Authorization: 'Bearer ' + token }, signal });
      if (!resposta.ok || !resposta.body) throw new Error('stream indisponível');
      const leitor = resposta.body.getReader();
      const decodificador = new TextDecoder();
      let buffer = '';
      while (!signal.aborted) {
        const parte = await leitor.read();
        if (parte.done) break;
        buffer += decodificador.decode(parte.value, { stream: true });
        const eventos = buffer.split('\n\n');
        buffer = eventos.pop();
        for (const evento of eventos) {
          const linha = evento.split('\n').find(item => item.startsWith('data: '));
          if (!linha) continue;
          tarefas = JSON.parse(linha.slice(6));
          carregada = true;
          desenhar();
        }
      }
      if (!signal.aborted) await new Promise(resolve => setTimeout(resolve, 10000));
    } catch (erro) {
      if (signal.aborted) return;
      await new Promise(resolve => setTimeout(resolve, 10000));
      if (!signal.aborted) {
        try {
          tarefas = await requisitar();
          carregada = true;
          desenhar();
        } catch {}
      }
    }
  }
}

function abrirFormulario(tarefa = null) {
  emEdicao = tarefa;
  formulario.reset();
  $('#cadastro-titulo').textContent = tarefa ? 'Editar tarefa' : 'Nova tarefa';
  formulario.querySelector('[type="submit"]').textContent = tarefa ? 'Salvar alterações' : 'Adicionar tarefa';
  $('#prioridade').value = tarefa?.prioridade || 'media';
  const categoria = tarefa?.categoria || 'outros';
  if (Object.hasOwn(categorias, categoria)) {
    categoriaSelect.value = categoria;
    categoriaPersonalizada.hidden = true;
  } else {
    categoriaSelect.value = 'personalizada';
    categoriaPersonalizada.hidden = false;
    categoriaPersonalizada.value = categoria;
  }
  if (tarefa) {
    $('#titulo').value = tarefa.titulo;
    $('#descricao').value = tarefa.descricao || '';
    $('#prazo').value = tarefa.prazo || '';
  }
  $('#form-erro').textContent = '';
  cadastro.showModal();
  $('#titulo').focus();
}

function categoriaDoFormulario() {
  return categoriaSelect.value === 'personalizada' ? categoriaPersonalizada.value.trim() : categoriaSelect.value;
}

function diferencas(tarefa, dados) {
  const anteriores = {
    titulo: tarefa.titulo,
    descricao: tarefa.descricao || '',
    prazo: tarefa.prazo || null,
    prioridade: tarefa.prioridade || 'media',
    categoria: tarefa.categoria || 'outros'
  };
  return Object.fromEntries(Object.entries(dados).filter(([campo, valor]) => valor !== anteriores[campo]));
}

async function salvarFormulario(evento) {
  evento.preventDefault();
  if (ocupada) return;
  const titulo = $('#titulo').value.trim();
  const categoria = categoriaDoFormulario();
  if (!titulo) {
    $('#form-erro').textContent = 'Escreva um título para a tarefa.';
    $('#titulo').focus();
    return;
  }
  if (!categoria) {
    $('#form-erro').textContent = 'Escolha ou digite uma categoria.';
    categoriaPersonalizada.focus();
    return;
  }
  bloquear(true);
  try {
    const dados = { titulo, descricao: $('#descricao').value.trim(), prazo: $('#prazo').value || null, prioridade: $('#prioridade').value, categoria };
    if (emEdicao) {
      const alteracoes = diferencas(emEdicao, dados);
      if (Object.keys(alteracoes).length) Object.assign(emEdicao, await requisitar('/' + emEdicao.id, 'PATCH', alteracoes));
      avisar('Alterações salvas.');
    } else {
      tarefas.unshift(await requisitar('', 'POST', dados));
      avisar('Tarefa adicionada.');
    }
    desenhar();
    cadastro.close();
  } catch (erro) {
    $('#form-erro').textContent = erro.message;
    bloquear(false);
  } finally {
    if (!cadastro.open) {
      const foco = emEdicao && lista.querySelector('[data-id="' + emEdicao.id + '"] .edit');
      (foco || $('#nova')).focus();
    }
  }
}

async function alternarConclusao(evento) {
  if (!evento.target.matches('.toggle') || ocupada) return;
  const id = evento.target.closest('li').dataset.id;
  const tarefa = tarefas.find(item => item.id === id);
  const concluida = evento.target.checked;
  const anterior = tarefa.concluida;
  bloquear(true);
  try {
    Object.assign(tarefa, await requisitar('/' + id, 'PATCH', { concluida }));
    avisar(concluida ? 'Tarefa concluída.' : 'Tarefa reaberta.');
  } catch (erro) {
    tarefa.concluida = anterior;
    avisar(erro.message);
  }
  desenhar();
  const foco = document.querySelector('[data-id="' + id + '"] .toggle') || $('[data-filtro="' + filtro + '"]');
  foco?.focus();
}

function abrirExclusao(tarefa) {
  selecionada = tarefa;
  $('#aviso').textContent = '“' + tarefa.titulo + '” será excluída permanentemente.';
  $('#excluir-erro').textContent = '';
  exclusao.showModal();
}

function cliqueNaLista(evento) {
  const botao = evento.target.closest('.task-actions button');
  if (!botao || ocupada) return;
  const tarefa = tarefas.find(item => item.id === botao.closest('li').dataset.id);
  if (!tarefa) return;
  if (botao.matches('.edit')) abrirFormulario(tarefa);
  else abrirExclusao(tarefa);
}

async function excluirSelecionada() {
  if (!selecionada || ocupada) return;
  bloquear(true);
  try {
    await requisitar('/' + selecionada.id, 'DELETE');
    tarefas = tarefas.filter(tarefa => tarefa.id !== selecionada.id);
    selecionada = null;
    exclusao.close();
    desenhar();
    avisar('Tarefa excluída.');
    $('[data-filtro="' + filtro + '"]')?.focus();
  } catch (erro) {
    $('#excluir-erro').textContent = erro.message;
    bloquear(false);
  }
}

function exportarCsv() {
  const cabecalho = ['Título', 'Descrição', 'Categoria', 'Prioridade', 'Status', 'Data de criação', 'Prazo', 'Data de conclusão'];
  const linhas = tarefas.map(tarefa => [
    tarefa.titulo, tarefa.descricao || '', nomeCategoria(tarefa.categoria || 'outros'),
    prioridades[tarefa.prioridade] || 'Média', tarefa.concluida ? 'Concluída' : 'Pendente',
    formatarData(tarefa.criadaEm), tarefa.prazo ? formatarData(tarefa.prazo, dataPrazo) : '',
    tarefa.concluidaEm ? formatarData(tarefa.concluidaEm) : ''
  ]);
  const escapar = valor => '"' + String(valor).replace(/"/g, '""') + '"';
  const csv = '\uFEFF' + [cabecalho, ...linhas].map(linha => linha.map(escapar).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'taskflow-tarefas.csv';
  link.click();
  URL.revokeObjectURL(url);
  avisar('CSV exportado.');
}

$('#tema').onclick = () => {
  tema = tema === 'escuro' ? 'claro' : 'escuro';
  localStorage.setItem('taskflow-tema', tema);
  aplicarTema();
};
$('#sair').onclick = async () => {
  sincronizacao?.abort();
  try { await sair(); } catch { avisar('Falha ao sair. Tente novamente.'); }
};
$('#nova').onclick = () => abrirFormulario();
$('#recarregar').onclick = carregar;
$('#exportar').onclick = exportarCsv;
$('#excluir').onclick = excluirSelecionada;
categoriaSelect.onchange = () => {
  categoriaPersonalizada.hidden = categoriaSelect.value !== 'personalizada';
  if (!categoriaPersonalizada.hidden) categoriaPersonalizada.focus();
};
busca.oninput = () => { if (carregada) desenhar(); };
ordem.onchange = prioridadeFiltro.onchange = categoriaFiltro.onchange = () => { if (carregada) desenhar(); };
document.querySelectorAll('[data-filtro]').forEach(botao => {
  botao.onclick = () => {
    if (ocupada) return;
    filtro = botao.dataset.filtro;
    document.querySelectorAll('[data-filtro]').forEach(item => item.setAttribute('aria-pressed', String(item === botao)));
    desenhar();
  };
});
document.querySelectorAll('[data-todas]').forEach(link => {
  link.onclick = () => {
    if (ocupada) return;
    busca.value = '';
    filtro = 'todas';
    document.querySelector('[data-filtro="todas"]').click();
  };
});
for (const dialogo of [cadastro, exclusao]) {
  dialogo.querySelector('[data-fechar]').onclick = () => dialogo.close();
  dialogo.addEventListener('cancel', evento => { if (ocupada) evento.preventDefault(); });
}
formulario.onsubmit = salvarFormulario;
lista.onchange = historicoLista.onchange = alternarConclusao;
lista.onclick = historicoLista.onclick = cliqueNaLista;

function indicarSecao() {
  for (const link of document.querySelectorAll('nav a')) {
    if (link.hash === (location.hash || '#principal')) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
}
window.addEventListener('hashchange', indicarSecao);
indicarSecao();
$('#hoje').textContent = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());

observar(atual => {
  if (!atual || atual.uid !== usuario?.uid) {
    sincronizacao?.abort();
    document.body.hidden = true;
    location.replace('../index.html');
  }
});
document.body.hidden = false;
carregar().then(iniciarSincronizacao);
