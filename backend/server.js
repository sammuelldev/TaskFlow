const express = require('express');
const path = require('node:path');
const { FieldValue } = require('firebase-admin/firestore');
const { conectarFirestore } = require('./firebase');

const { getAuth } = require('firebase-admin/auth');

const PRIORIDADES = new Set(['alta', 'media', 'baixa']);
const CATEGORIA_PADRAO = 'outros';

function dataComoIso(valor) {
  if (!valor) return null;
  if (typeof valor.toDate === 'function') return valor.toDate().toISOString();
  if (valor instanceof Date) return valor.toISOString();
  return typeof valor === 'string' ? valor : null;
}

function serializarTarefa(doc) {
  const dados = doc.data();
  return {
    id: doc.id,
    titulo: dados.titulo,
    descricao: dados.descricao || '',
    concluida: Boolean(dados.concluida),
    prazo: dados.prazo || null,
    prioridade: PRIORIDADES.has(dados.prioridade) ? dados.prioridade : 'media',
    categoria: typeof dados.categoria === 'string' && dados.categoria.trim() ? dados.categoria.trim() : CATEGORIA_PADRAO,
    criadaEm: dataComoIso(dados.criadaEm),
    concluidaEm: dataComoIso(dados.concluidaEm)
  };
}

function validarCampos(dados) {
  if ('titulo' in dados && (typeof dados.titulo !== 'string' || !dados.titulo.trim() || dados.titulo.trim().length > 120)) {
    return 'Escreva um título de até 120 caracteres.';
  }
  if ('descricao' in dados && (typeof dados.descricao !== 'string' || dados.descricao.trim().length > 1000)) {
    return 'A descrição deve ser um texto de até 1.000 caracteres.';
  }
  if ('concluida' in dados && typeof dados.concluida !== 'boolean') return 'Envie um status válido.';
  if ('prioridade' in dados && !PRIORIDADES.has(dados.prioridade)) return 'Escolha uma prioridade válida.';
  if ('categoria' in dados && (typeof dados.categoria !== 'string' || dados.categoria.trim().length > 40)) {
    return 'A categoria deve ter até 40 caracteres.';
  }
  if ('prazo' in dados && dados.prazo !== null) {
    const prazo = dados.prazo;
    const data = typeof prazo === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(prazo)
      ? new Date(prazo + 'T00:00:00Z') : null;
    if (!data || !Number.isFinite(data.getTime()) || prazo.startsWith('0000') || data.toISOString().slice(0, 10) !== prazo) {
      return 'Informe um prazo válido no formato YYYY-MM-DD.';
    }
  }
}

function criarApp(db, verificar = token => getAuth().verifyIdToken(token)) {
  const app = express();
  app.disable('x-powered-by');
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.use('/api', async (req, res, next) => {
    const origem = process.env.FRONTEND_ORIGIN;
    if (origem && req.get('Origin') === origem) {
      res.set('Access-Control-Allow-Origin', origem);
      res.vary('Origin');
      res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    const token = /^Bearer (.+)$/.exec(req.get('Authorization') || '');
    if (!token) return res.status(401).json({ erro: 'Entre na sua conta.' });
    let usuario;
    try { usuario = await verificar(token[1]); }
    catch { return res.status(401).json({ erro: 'Sessão inválida. Entre novamente.' }); }
    req.tarefas = db.collection('usuarios').doc(usuario.uid).collection('tarefas');
    next();
  });
  app.use(express.json({ limit: '16kb' }));

  // O Express publica exclusivamente os arquivos da interface.
  app.use(express.static(path.join(__dirname, '..', 'frontend')));

  app.param('id', (req, res, next, id) => {
    if (!/^[A-Za-z0-9]{20}$/.test(id)) {
      return res.status(400).json({ erro: 'Identificador de tarefa inválido.' });
    }
    next();
  });

  app.get('/api/tarefas', async (req, res) => {
    const resultado = await req.tarefas.orderBy('criadaEm', 'desc').get();
    res.json(resultado.docs.map(serializarTarefa));
  });

  app.get('/api/tarefas/stream', (req, res) => {
    res.set({
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no'
    });
    res.flushHeaders();
    const enviar = snapshot => {
      res.write(`data: ${JSON.stringify(snapshot.docs.map(serializarTarefa))}\n\n`);
    };
    const falhar = erro => {
      console.error('Falha na sincronização:', erro.code || erro.name);
      res.write(`event: erro\ndata: ${JSON.stringify({ erro: 'A sincronização em tempo real foi interrompida.' })}\n\n`);
    };
    const cancelar = req.tarefas.orderBy('criadaEm', 'desc').onSnapshot(enviar, falhar);
    req.on('close', () => cancelar());
  });

  app.post('/api/tarefas', async (req, res) => {
    const { titulo, descricao = '', prazo = null, prioridade = 'media', categoria = CATEGORIA_PADRAO } = req.body || {};
    const erro = validarCampos({ titulo, descricao, prazo, prioridade, categoria });
    if (erro) return res.status(400).json({ erro });
    const ref = req.tarefas.doc();
    const dados = {
      titulo: titulo.trim(), descricao: descricao.trim(), prazo,
      prioridade, categoria: categoria.trim() || CATEGORIA_PADRAO,
      concluida: false, concluidaEm: null
    };
    const escrita = await ref.create({ ...dados, criadaEm: FieldValue.serverTimestamp() });
    res.status(201).json({ id: ref.id, ...dados, criadaEm: escrita.writeTime.toDate().toISOString() });
  });

  app.patch('/api/tarefas/:id', async (req, res) => {
    const dados = req.body || {};
    const campos = Object.keys(dados);
    if (!campos.length || campos.some(campo => !['titulo', 'descricao', 'prazo', 'concluida', 'prioridade', 'categoria'].includes(campo))) {
      return res.status(400).json({ erro: 'Envie apenas os campos editáveis da tarefa.' });
    }
    const erro = validarCampos(dados);
    if (erro) return res.status(400).json({ erro });
    if ('titulo' in dados) dados.titulo = dados.titulo.trim();
    if ('descricao' in dados) dados.descricao = dados.descricao.trim();
    if ('categoria' in dados) dados.categoria = dados.categoria.trim() || CATEGORIA_PADRAO;
    const referencia = req.tarefas.doc(req.params.id);
    const atualizacoes = { ...dados };
    if ('concluida' in dados) atualizacoes.concluidaEm = dados.concluida ? FieldValue.serverTimestamp() : null;
    await referencia.update(atualizacoes);
    const salvo = await referencia.get();
    res.json(serializarTarefa(salvo));
  });

  app.delete('/api/tarefas/:id', async (req, res) => {
    await req.tarefas.doc(req.params.id).delete({ exists: true });
    res.sendStatus(204);
  });

  app.use('/api', (req, res) => res.status(404).json({ erro: 'Rota não encontrada.' }));
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed' || err instanceof URIError) {
      return res.status(400).json({ erro: 'Requisição inválida.' });
    }
    if (err.status === 413) return res.status(413).json({ erro: 'Conteúdo muito grande.' });
    if (['PATCH', 'DELETE'].includes(req.method) && (err.code === 5 || err.code === 9)) {
      return res.status(404).json({ erro: 'Tarefa não encontrada. Atualize a página.' });
    }
    console.error('Falha na API:', err.code || err.name);
    res.status(503).json({ erro: 'Falha ao acessar o Firestore. Confira a conexão, o banco e a permissão da chave.' });
  });
  return app;
}

if (require.main === module) {
  try {
    const porta = Number(process.env.PORT || 3000);
    criarApp(conectarFirestore()).listen(porta, process.env.PORT ? '0.0.0.0' : '127.0.0.1', () => {
      console.log('TaskFlow iniciado na porta', porta);
    }).on('error', err => {
      console.error(err.code === 'EADDRINUSE' ? 'A porta 3000 já está em uso.' : 'Falha ao iniciar o servidor.');
      process.exitCode = 1;
    });
  } catch (err) {
    console.error(err.message.startsWith('Coloque') || err.message.startsWith('Remova')
      ? err.message : 'Confira se a chave em backend/credenciais/firebase-admin.json é um JSON válido do Firebase Admin.');
    process.exitCode = 1;
  }
}
module.exports = { criarApp };
