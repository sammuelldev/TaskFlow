const express = require('express');
const path = require('node:path');
const { FieldValue } = require('firebase-admin/firestore');
const { conectarFirestore } = require('./firebase');

const { getAuth } = require('firebase-admin/auth');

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
    res.json(resultado.docs.map(doc => {
      const { titulo, descricao, concluida, criadaEm } = doc.data();
      return { id: doc.id, titulo, descricao, concluida, criadaEm: criadaEm.toDate().toISOString() };
    }));
  });

  app.post('/api/tarefas', async (req, res) => {
    const { titulo, descricao = '' } = req.body || {};
    if (typeof titulo !== 'string' || !titulo.trim() || titulo.trim().length > 120) {
      return res.status(400).json({ erro: 'Escreva um título de até 120 caracteres.' });
    }
    if (typeof descricao !== 'string' || descricao.trim().length > 1000) {
      return res.status(400).json({ erro: 'A descrição deve ser um texto de até 1.000 caracteres.' });
    }
    const ref = req.tarefas.doc();
    const dados = { titulo: titulo.trim(), descricao: descricao.trim(), concluida: false };
    const escrita = await ref.create({ ...dados, criadaEm: FieldValue.serverTimestamp() });
    res.status(201).json({ id: ref.id, ...dados, criadaEm: escrita.writeTime.toDate().toISOString() });
  });

  app.patch('/api/tarefas/:id', async (req, res) => {
    const { concluida } = req.body || {};
    if (typeof concluida !== 'boolean' || Object.keys(req.body).length !== 1) {
      return res.status(400).json({ erro: 'Envie apenas o campo concluida com true ou false.' });
    }
    await req.tarefas.doc(req.params.id).update({ concluida });
    res.json({ id: req.params.id, concluida });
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
