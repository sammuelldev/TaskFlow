const fs = require('node:fs');
const path = require('node:path');
const { cert, initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

function conectarFirestore() {
  const arquivo = process.env.GOOGLE_APPLICATION_CREDENTIALS || path.join(__dirname, 'credenciais', 'firebase-admin.json');
  if (!fs.existsSync(arquivo)) {
    throw new Error('Coloque a chave em backend/credenciais/firebase-admin.json e inicie novamente.');
  }
  if (process.env.FIRESTORE_EMULATOR_HOST) {
    throw new Error('Remova FIRESTORE_EMULATOR_HOST do ambiente para usar o Cloud Firestore.');
  }
  const chave = JSON.parse(fs.readFileSync(arquivo, 'utf8').replace(/^\uFEFF/, ''));
  const app = initializeApp({ credential: cert(chave), projectId: chave.project_id });
  return getFirestore(app);
}

module.exports = { conectarFirestore };
