import { auth, sessaoPronta, observar, sair } from './sessao.js';
import { apiBase } from './config.js';

await sessaoPronta;
const usuario = auth.currentUser;
if (!usuario) location.replace('./index.html');
observar(atual => {
  if (!atual || atual.uid !== usuario?.uid) {
    document.body.hidden = true;
    location.replace('./index.html');
  }
});
document.querySelector('#sair').onclick = async () => {
  try { await sair(); } catch { avisar('Falha ao sair. Tente novamente.'); }
};
const $ = seletor => document.querySelector(seletor);
const lista = $('#lista');
const cadastro = $('#cadastro');
const exclusao = $('#exclusao');
const formulario = $('#formulario');
const busca = $('#busca');
const ordem = $('#ordem');
const dataCurta = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' });
const dataPrazo = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'UTC' });
const dataCompleta = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeStyle: 'short' });

// Mantém a última resposta da API apenas para desenhar e filtrar a tela.
let tarefas = [];
let filtro = 'todas';
let selecionada = null;
let emEdicao = null;
let ocupada = false;
let carregada = false;
let avisoTimer;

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

function avisar(texto) {
  clearTimeout(avisoTimer);
  $('#feedback').textContent = texto;
  avisoTimer = setTimeout(() => { $('#feedback').textContent = ''; }, 5500);
}

function bloquear(valor) {
  ocupada = valor;
  for (const controle of document.querySelectorAll('.toggle,.icon,dialog button,#formulario input,#descricao,#recarregar')) {
    controle.disabled = valor;
  }
  $('#nova').disabled = valor || !carregada;
  busca.disabled = ordem.disabled = valor || !carregada;
}

function mostrarEstado(titulo, texto, repetir = false) {
  $('#estado').hidden = false;
  $('#estado-titulo').textContent = titulo;
  $('#estado-texto').textContent = texto;
  $('#recarregar').hidden = !repetir;
}

function diaLocal(data) {
  return [data.getFullYear(), String(data.getMonth() + 1).padStart(2, '0'), String(data.getDate()).padStart(2, '0')].join('-');
}

function emAtraso(tarefa, hoje) {
  return !tarefa.concluida && Boolean(tarefa.prazo) && tarefa.prazo < hoje;
}

function normalizar(texto) {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

function compararPrazos(a, b) {
  if (!a.prazo || !b.prazo) return Number(Boolean(b.prazo)) - Number(Boolean(a.prazo));
  return Number(a.concluida) - Number(b.concluida) || a.prazo.localeCompare(b.prazo);
}

function desenhar() {
  const agora = new Date();
  const hoje = diaLocal(agora);
  const amanha = diaLocal(new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + 1));
  const total = tarefas.length;
  const feitas = tarefas.filter(t => t.concluida).length;
  const pendentes = total - feitas;
  $('#contagem').textContent = [
    total + (total === 1 ? ' tarefa' : ' tarefas'),
    pendentes + (pendentes === 1 ? ' pendente' : ' pendentes'),
    feitas + (feitas === 1 ? ' concluída' : ' concluídas')
  ].join(' · ');
  $('#feitas').textContent = feitas;
  $('#total').textContent = total;
  $('#progresso').max = total || 1;
  $('#progresso').value = feitas;
  let ritmo = 'Adicione a primeira tarefa para começar.';
  if (total && feitas === total) ritmo = 'Tudo concluído por aqui.';
  else if (total && !feitas) ritmo = 'Sua primeira conclusão vem aí.';
  else if (feitas * 2 === total && total) ritmo = 'Metade do caminho percorrido.';
  else if (feitas) ritmo = Math.round(100 * feitas / total) + '% das tarefas concluídas.';
  $('#ritmo-texto').textContent = ritmo;

  const termo = normalizar(busca.value);
  const visiveis = tarefas.filter(tarefa => {
    if (filtro === 'atrasadas' && !emAtraso(tarefa, hoje)) return false;
    if (filtro === 'pendentes' && tarefa.concluida) return false;
    if (filtro === 'concluidas' && !tarefa.concluida) return false;
    return !termo || normalizar(tarefa.titulo).includes(termo) || normalizar(tarefa.descricao || '').includes(termo);
  });
  if (ordem.value === 'prazo') visiveis.sort(compararPrazos);
  lista.replaceChildren();
  $('#estado').hidden = true;
  if (!total) mostrarEstado('Sua lista está vazia', 'Use “Nova tarefa” para adicionar a primeira.');
  else if (!visiveis.length) {
    if (termo) mostrarEstado('Nenhuma tarefa encontrada', 'Tente outro termo ou selecione outro filtro.');
    else if (filtro === 'atrasadas') mostrarEstado('Nenhuma tarefa em atraso', 'As tarefas pendentes com prazo vencido aparecem aqui.');
    else if (filtro === 'pendentes') mostrarEstado('Nenhuma tarefa pendente', 'Todas as suas tarefas foram concluídas.');
    else mostrarEstado('Nenhuma tarefa concluída', 'Marque uma tarefa na lista para vê-la aqui.');
  }
  for (const tarefa of visiveis) {
    const linha = $('#linha').content.firstElementChild.cloneNode(true);
    linha.dataset.id = tarefa.id;
    linha.classList.toggle('done', tarefa.concluida);
    const check = linha.querySelector('.toggle');
    check.checked = tarefa.concluida;
    check.setAttribute('aria-label', (tarefa.concluida ? 'Reabrir ' : 'Concluir ') + tarefa.titulo);
    linha.querySelector('strong').textContent = tarefa.titulo;
    const descricao = linha.querySelector('p');
    descricao.textContent = tarefa.descricao;
    descricao.hidden = !tarefa.descricao;
    const data = new Date(tarefa.criadaEm);
    const time = linha.querySelector('.created time');
    time.dateTime = tarefa.criadaEm;
    time.textContent = dataCurta.format(data);
    time.title = 'Criada em ' + dataCompleta.format(data);
    time.setAttribute('aria-label', time.title);
    if (tarefa.prazo) {
      const prazo = linha.querySelector('.deadline');
      prazo.hidden = false;
      const dia = prazo.querySelector('time');
      dia.dateTime = tarefa.prazo;
      let rotulo = dataPrazo.format(new Date(tarefa.prazo + 'T00:00:00Z'));
      if (tarefa.prazo === hoje) rotulo = 'Hoje';
      if (tarefa.prazo === amanha) rotulo = 'Amanhã';
      dia.textContent = 'Prazo: ' + rotulo;
      prazo.querySelector('small').hidden = !emAtraso(tarefa, hoje);
    }
    linha.querySelector('.pill').textContent = tarefa.concluida ? 'Concluída' : 'Pendente';
    const remover = linha.querySelector('.remove');
    remover.title = 'Excluir ' + tarefa.titulo;
    remover.setAttribute('aria-label', remover.title);
    lista.append(linha);
  }
}

function filtrar(valor) {
  filtro = valor;
  for (const botao of document.querySelectorAll('[data-filtro]')) {
    botao.setAttribute('aria-pressed', String(botao.dataset.filtro === valor));
  }
  if (carregada) desenhar();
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
  } finally {
    bloquear(false);
  }
}

$('#hoje').textContent = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'long', day: 'numeric', month: 'long'
}).format(new Date());

busca.oninput = ordem.onchange = () => { if (carregada) desenhar(); };
document.querySelectorAll('[data-filtro]').forEach(botao => {
  botao.onclick = () => { if (!ocupada) filtrar(botao.dataset.filtro); };
});
document.querySelectorAll('[data-todas]').forEach(link => {
  link.onclick = () => {
    if (ocupada) return;
    busca.value = '';
    filtrar('todas');
  };
});
function indicarSecao() {
  for (const link of document.querySelectorAll('nav a')) {
    if (link.hash === (location.hash || '#principal')) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
}
window.addEventListener('hashchange', indicarSecao);
indicarSecao();
function abrirFormulario(tarefa = null) {
  emEdicao = tarefa;
  formulario.reset();
  $('#cadastro-titulo').textContent = tarefa ? 'Editar tarefa' : 'Nova tarefa';
  formulario.querySelector('[type="submit"]').textContent = tarefa ? 'Salvar alterações' : 'Adicionar tarefa';
  if (tarefa) {
    $('#titulo').value = tarefa.titulo;
    $('#descricao').value = tarefa.descricao || '';
    $('#prazo').value = tarefa.prazo || '';
  }
  $('#form-erro').textContent = '';
  cadastro.showModal();
}
$('#nova').onclick = () => abrirFormulario();
$('#recarregar').onclick = carregar;
for (const dialogo of [cadastro, exclusao]) {
  dialogo.querySelector('[data-fechar]').onclick = () => dialogo.close();
  dialogo.addEventListener('cancel', evento => { if (ocupada) evento.preventDefault(); });
}

formulario.onsubmit = async evento => {
  evento.preventDefault();
  if (ocupada) return;
  const titulo = $('#titulo').value.trim();
  if (!titulo) {
    $('#form-erro').textContent = 'Escreva um título para a tarefa.';
    $('#titulo').focus();
    return;
  }
  $('#form-erro').textContent = '';
  bloquear(true);
  try {
    const dados = { titulo, descricao: $('#descricao').value.trim(), prazo: $('#prazo').value || null };
    if (emEdicao) {
      const alteracoes = Object.fromEntries(Object.entries(dados).filter(([campo, valor]) => valor !== emEdicao[campo]));
      if (Object.keys(alteracoes).length) {
        const atualizada = await requisitar('/' + emEdicao.id, 'PATCH', alteracoes);
        Object.assign(emEdicao, atualizada);
      }
    } else {
      tarefas.unshift(await requisitar('', 'POST', dados));
    }
    desenhar();
    cadastro.close();
    avisar(emEdicao ? 'Alterações salvas.' : 'Tarefa adicionada.');
  } catch (erro) {
    $('#form-erro').textContent = erro.message;
  } finally {
    bloquear(false);
    if (!cadastro.open) {
      const editar = emEdicao && lista.querySelector('[data-id="' + emEdicao.id + '"] .edit');
      (editar || $('#nova')).focus();
    }
  }
};

lista.onchange = async evento => {
  if (!evento.target.matches('.toggle') || ocupada) return;
  const id = evento.target.closest('li').dataset.id;
  const tarefa = tarefas.find(t => t.id === id);
  const concluida = evento.target.checked;
  evento.target.checked = tarefa.concluida;
  bloquear(true);
  try {
    const atualizada = await requisitar('/' + id, 'PATCH', { concluida });
    tarefa.concluida = atualizada.concluida;
    avisar(concluida ? 'Tarefa concluída.' : 'Tarefa marcada como pendente.');
  } catch (erro) {
    avisar(erro.message);
  } finally {
    desenhar();
    bloquear(false);
    const foco = lista.querySelector('[data-id="' + id + '"] .toggle') || $('[data-filtro="' + filtro + '"]');
    foco.focus();
  }
};

lista.onclick = evento => {
  const botao = evento.target.closest('.task-actions button');
  if (!botao || ocupada) return;
  const tarefa = tarefas.find(t => t.id === botao.closest('li').dataset.id);
  if (botao.matches('.edit')) return abrirFormulario(tarefa);
  selecionada = tarefa;
  $('#aviso').textContent = '“' + selecionada.titulo + '” será excluída permanentemente.';
  $('#excluir-erro').textContent = '';
  exclusao.showModal();
};

$('#excluir').onclick = async () => {
  if (!selecionada || ocupada) return;
  bloquear(true);
  try {
    await requisitar('/' + selecionada.id, 'DELETE');
    tarefas = tarefas.filter(t => t.id !== selecionada.id);
    selecionada = null;
    exclusao.close();
    desenhar();
    avisar('Tarefa excluída.');
    $('[data-filtro="' + filtro + '"]').focus();
  } catch (erro) {
    $('#excluir-erro').textContent = erro.message;
  } finally {
    bloquear(false);
  }
};

if (usuario) {
  document.body.hidden = false;
  carregar();
}
