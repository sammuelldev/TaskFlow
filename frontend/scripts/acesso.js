const el = id => document.getElementById(id);
let nova = false;
let tema = localStorage.getItem('taskflow-tema') === 'escuro' ? 'escuro' : 'claro';
document.documentElement.dataset.tema = tema;
el('tema').textContent = tema === 'escuro' ? 'Modo claro' : 'Modo escuro';
el('tema').onclick = () => {
  tema = tema === 'escuro' ? 'claro' : 'escuro';
  localStorage.setItem('taskflow-tema', tema);
  document.documentElement.dataset.tema = tema;
  el('tema').textContent = tema === 'escuro' ? 'Modo claro' : 'Modo escuro';
};
async function preparar() {
  const { auth, sessaoPronta, entrar, cadastrar, observar } = await import('./sessao.js');
  await sessaoPronta;
  observar(user => { if (user) location.replace('./tarefas.html'); });
  if (auth.currentUser) return;
  el('enviar').disabled = el('alternar').disabled = false;
  el('alternar').onclick = () => {
    nova = !nova;
    const acao = nova ? 'Criar conta' : 'Entrar';
    el('cabecalho').textContent = el('enviar').textContent = acao;
    el('instrucao').textContent = nova ? 'Cadastre seu e-mail e crie uma senha de pelo menos 6 caracteres.' : 'Acesse sua lista de tarefas.';
    el('alternar').textContent = nova ? 'Já tenho conta' : 'Criar conta';
    el('senha').value = '';
    el('senha').autocomplete = nova ? 'new-password' : 'current-password';
    el('senha').minLength = nova ? 6 : 1;
    el('erro').textContent = '';
  };
  el('acesso').onsubmit = async evento => {
    evento.preventDefault();
    if (el('enviar').disabled) return;
    el('enviar').disabled = el('alternar').disabled = true;
    el('erro').textContent = '';
    try {
      const acao = nova ? cadastrar : entrar;
      await acao(el('email').value.trim(), el('senha').value);
    } catch (e) {
      const mensagens = {
        'auth/network-request-failed': 'Confira sua conexão e tente novamente.',
        'auth/too-many-requests': 'Muitas tentativas. Aguarde um pouco antes de tentar novamente.',
        'auth/weak-password': 'Escolha uma senha mais forte.',
        'auth/email-already-in-use': 'Esse e-mail já tem uma conta. Use Entrar.'
      };
      el('erro').textContent = mensagens[e.code] || (nova ? 'Falha ao criar a conta. Confira os dados e a configuração do Firebase.' : 'Falha ao entrar. Confira seu e-mail e senha.');
      el('enviar').disabled = el('alternar').disabled = false;
    }
  };
}
preparar().catch(() => { el('erro').textContent = 'Confira a configuração Web em frontend/scripts/config.js e a conexão com a internet.'; });
