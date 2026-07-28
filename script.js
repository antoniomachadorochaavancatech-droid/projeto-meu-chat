// 1. CONFIGURAÇÃO DO FIREBASE
const firebaseConfig = {
  apiKey: "AIzaSyBJrrL8UVJhUtLqwLQUEAESAj-z0JTxs_k",
  authDomain: "projetomeuchat-c9cc4.firebaseapp.com",
  projectId: "projetomeuchat-c9cc4",
  storageBucket: "projetomeuchat-c9cc4.firebasestorage.app",
  messagingSenderId: "437990407465",
  appId: "1:437990407465:web:a5b3ff47b733158f5c8b38"
};

firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();

const AVATAR_PADRAO = "https://cdn-icons-png.flaticon.com/512/149/149071.png";

let salaAtualId = null;
let escutadorMensagens = null;
let emCooldown = false;
let imagemLocalBase64 = null;

// Controle de Posicionamento da Foto no Modal
let cropScale = 1;
let cropPosX = 0;
let cropPosY = 0;
let isDragging = false;
let startX, startY;

// 2. ELEMENTOS DO DOM
const campoNome = document.getElementById('username');
const campoNovoChat = document.getElementById('new-room-name');
const campoAvatarFile = document.getElementById('new-room-avatar-file');
const previewNomeArquivo = document.getElementById('file-name-preview');

const btnCriarChat = document.getElementById('create-room-btn');
const listaSalas = document.getElementById('rooms-list');

const welcomeScreen = document.getElementById('welcome-screen');
const chatScreen = document.getElementById('chat-screen');
const tituloSalaAtual = document.getElementById('current-room-title');
const imgSalaAtual = document.getElementById('current-room-img');

const btnEditarAvatar = document.getElementById('edit-avatar-btn');
const btnSairChat = document.getElementById('leave-room-btn');

const caixaMensagens = document.getElementById('chat-box');
const campoTexto = document.getElementById('message');
const btnEnviar = document.getElementById('send-btn');

// Elementos do Modal
const cropModal = document.getElementById('crop-modal');
const modalFileInput = document.getElementById('modal-file-input');
const cropViewport = document.getElementById('crop-viewport');
const cropImage = document.getElementById('crop-image');
const zoomRange = document.getElementById('zoom-range');
const cancelCropBtn = document.getElementById('cancel-crop-btn');
const saveCropBtn = document.getElementById('save-crop-btn');

imgSalaAtual.onerror = () => { imgSalaAtual.src = AVATAR_PADRAO; };

// FUNÇÃO DE PROCESSAMENTO DE IMAGEM INICIAL
function redimensionarEComprimir(base64Url, callback) {
  const img = new Image();
  img.src = base64Url;
  img.onload = () => {
    const canvas = document.createElement('canvas');
    const tamanho = 200;
    canvas.width = tamanho;
    canvas.height = tamanho;
    const ctx = canvas.getContext('2d');
    
    ctx.drawImage(img, 0, 0, tamanho, tamanho);
    callback(canvas.toDataURL('image/jpeg', 0.85));
  };
  img.onerror = () => callback(AVATAR_PADRAO);
}

// 3. SELEÇÃO DE FOTO AO CRIAR A SALA
campoAvatarFile.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (file) {
    previewNomeArquivo.textContent = file.name;
    const reader = new FileReader();
    reader.onload = (event) => {
      redimensionarEComprimir(event.target.result, (imgPronta) => {
        imagemLocalBase64 = imgPronta;
      });
    };
    reader.readAsDataURL(file);
  } else {
    previewNomeArquivo.textContent = 'Nenhuma foto selecionada';
    imagemLocalBase64 = null;
  }
});

// 4. CARREGAR LISTA DE SALAS
db.collection("salas").onSnapshot((snapshot) => {
  listaSalas.innerHTML = '';
  if (snapshot.empty) {
    listaSalas.innerHTML = '<div style="font-size: 13px; color: #999;">Nenhum chat criado.</div>';
    return;
  }

  snapshot.forEach((doc) => {
    const sala = doc.data();
    const divRoom = document.createElement('div');
    divRoom.classList.add('room-item');
    if (doc.id === salaAtualId) divRoom.classList.add('active');

    const avatarUrl = sala.avatar || AVATAR_PADRAO;

    divRoom.innerHTML = `
      <img src="${avatarUrl}" alt="Avatar" onerror="this.onerror=null; this.src='${AVATAR_PADRAO}';">
      <span>${sala.nome}</span>
    `;

    divRoom.addEventListener('click', () => {
      entrarNaSala(doc.id, sala.nome, avatarUrl);
    });

    listaSalas.appendChild(divRoom);
  });
});

// 5. CRIAR SALA
btnCriarChat.addEventListener('click', () => {
  const nomeSala = campoNovoChat.value.trim();

  if (nomeSala === '') {
    alert('Digite um nome para o chat!');
    return;
  }

  const fotoFinal = imagemLocalBase64 || AVATAR_PADRAO;

  db.collection("salas").add({
    nome: nomeSala,
    avatar: fotoFinal,
    criadoEm: firebase.firestore.FieldValue.serverTimestamp()
  }).then((docRef) => {
    campoNovoChat.value = '';
    campoAvatarFile.value = '';
    previewNomeArquivo.textContent = 'Nenhuma foto selecionada';
    imagemLocalBase64 = null;

    entrarNaSala(docRef.id, nomeSala, fotoFinal);
  }).catch((err) => {
    alert('Erro ao criar sala!');
    console.error(err);
  });
});

// 6. ENTRAR NA SALA
function entrarNaSala(salaId, nomeSala, avatarUrl) {
  const usuario = campoNome.value.trim();

  if (usuario === '') {
    alert('Por favor, informe seu nome na barra lateral!');
    return;
  }

  salaAtualId = salaId;
  tituloSalaAtual.textContent = nomeSala;
  imgSalaAtual.src = avatarUrl || AVATAR_PADRAO;

  welcomeScreen.classList.add('hidden');
  chatScreen.classList.remove('hidden');

  escutarMensagens(salaAtualId);
}

// 7. ABRIR MODAL DE AJUSTE
btnEditarAvatar.addEventListener('click', () => {
  if (!salaAtualId) return;

  cropImage.src = imgSalaAtual.src;
  
  // Ajusta proporcionalmente a imagem assim que carregar
  cropImage.onload = () => {
    carregarProporcoesDaImagem();
  };

  if (cropImage.complete) {
    carregarProporcoesDaImagem();
  }

  cropModal.classList.remove('hidden');
});

function carregarProporcoesDaImagem() {
  const viewportWidth = 220;
  const viewportHeight = 220;
  
  // Ajusta a escala base para caber perfeitamente na janela
  let ratio = Math.max(viewportWidth / cropImage.naturalWidth, viewportHeight / cropImage.naturalHeight);
  
  cropImage.style.width = `${cropImage.naturalWidth * ratio}px`;
  cropImage.style.height = `${cropImage.naturalHeight * ratio}px`;

  cropScale = 1;
  cropPosX = 0;
  cropPosY = 0;
  zoomRange.value = 1;
  atualizarEstiloImagem();
}

function atualizarEstiloImagem() {
  cropImage.style.transform = `translate(${cropPosX}px, ${cropPosY}px) scale(${cropScale})`;
}

// Selecionar nova imagem no Modal
modalFileInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (file) {
    const reader = new FileReader();
    reader.onload = (event) => {
      cropImage.src = event.target.result;
    };
    reader.readAsDataURL(file);
  }
});

zoomRange.addEventListener('input', (e) => {
  cropScale = parseFloat(e.target.value);
  atualizarEstiloImagem();
});

// Movimento com Mouse
cropViewport.addEventListener('mousedown', (e) => {
  isDragging = true;
  startX = e.clientX - cropPosX;
  startY = e.clientY - cropPosY;
});

window.addEventListener('mousemove', (e) => {
  if (!isDragging) return;
  cropPosX = e.clientX - startX;
  cropPosY = e.clientY - startY;
  atualizarEstiloImagem();
});

window.addEventListener('mouseup', () => { isDragging = false; });

// Movimento com Toque (Celular)
cropViewport.addEventListener('touchstart', (e) => {
  isDragging = true;
  startX = e.touches[0].clientX - cropPosX;
  startY = e.touches[0].clientY - cropPosY;
});

window.addEventListener('touchmove', (e) => {
  if (!isDragging) return;
  cropPosX = e.touches[0].clientX - startX;
  cropPosY = e.touches[0].clientY - startY;
  atualizarEstiloImagem();
});

window.addEventListener('touchend', () => { isDragging = false; });

cancelCropBtn.addEventListener('click', () => {
  cropModal.classList.add('hidden');
});

// SALVAR CORTE DA IMAGEM
saveCropBtn.addEventListener('click', () => {
  if (!salaAtualId) return;

  saveCropBtn.disabled = true;
  saveCropBtn.textContent = 'Salvando...';

  const canvas = document.createElement('canvas');
  const size = 200;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
  ctx.clip();

  const viewportSize = 220;
  const imgWidth = parseFloat(cropImage.style.width);
  const imgHeight = parseFloat(cropImage.style.height);

  // Calcula escala e renderiza com precisão
  const scaleRatio = size / viewportSize;

  ctx.translate(size / 2, size / 2);
  ctx.translate(cropPosX * scaleRatio, cropPosY * scaleRatio);
  ctx.scale(cropScale, cropScale);

  ctx.drawImage(
    cropImage,
    - (imgWidth * scaleRatio) / 2,
    - (imgHeight * scaleRatio) / 2,
    imgWidth * scaleRatio,
    imgHeight * scaleRatio
  );

  const imagemAjustadaBase64 = canvas.toDataURL('image/jpeg', 0.85);

  db.collection("salas").doc(salaAtualId).update({
    avatar: imagemAjustadaBase64
  }).then(() => {
    imgSalaAtual.src = imagemAjustadaBase64;
    cropModal.classList.add('hidden');
    alert('Foto ajustada com sucesso!');
  }).catch((err) => {
    console.error("Erro ao salvar foto: ", err);
    alert('Erro ao salvar no banco. Tente novamente.');
  }).finally(() => {
    saveCropBtn.disabled = false;
    saveCropBtn.textContent = 'Salvar Ajuste';
  });
});

// 8. EXCLUIR / SAIR
btnSairChat.addEventListener('click', () => {
  if (!salaAtualId) return;

  const idParaExcluir = salaAtualId;

  if (escutadorMensagens) {
    escutadorMensagens();
    escutadorMensagens = null;
  }

  salaAtualId = null;
  caixaMensagens.innerHTML = '';

  chatScreen.classList.add('hidden');
  welcomeScreen.classList.remove('hidden');

  db.collection("salas").doc(idParaExcluir).delete();
});

// 9. ENVIAR MENSAGEM
function enviarMensagem() {
  const nome = campoNome.value.trim();
  const texto = campoTexto.value.trim();

  if (emCooldown || texto === '' || !salaAtualId) return;

  emCooldown = true;
  btnEnviar.disabled = true;
  btnEnviar.style.opacity = '0.6';

  db.collection("mensagens").add({
    salaId: salaAtualId,
    autor: nome,
    texto: texto,
    criadoEm: firebase.firestore.FieldValue.serverTimestamp()
  }).then(() => {
    campoTexto.value = '';
  }).finally(() => {
    setTimeout(() => {
      emCooldown = false;
      btnEnviar.disabled = false;
      btnEnviar.style.opacity = '1';
    }, 1500);
  });
}

btnEnviar.addEventListener('click', enviarMensagem);
campoTexto.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') enviarMensagem();
});

// 10. ESCUTAR MENSAGENS EM TEMPO REAL
function escutarMensagens(salaId) {
  if (escutadorMensagens) escutadorMensagens();

  escutadorMensagens = db.collection("mensagens")
    .where("salaId", "==", salaId)
    .onSnapshot((snapshot) => {
      caixaMensagens.innerHTML = '';
      const mensagens = [];

      snapshot.forEach((doc) => mensagens.push(doc.data()));

      mensagens.sort((a, b) => {
        const tA = a.criadoEm ? a.criadoEm.toMillis() : Date.now();
        const tB = b.criadoEm ? b.criadoEm.toMillis() : Date.now();
        return tA - tB;
      });

      mensagens.forEach((msg) => {
        if (msg.autor && msg.texto) {
          const divMsg = document.createElement('div');
          divMsg.classList.add('msg');
          divMsg.innerHTML = `<span class="msg-user">${msg.autor}</span>${msg.texto}`;
          caixaMensagens.appendChild(divMsg);
        }
      });

      caixaMensagens.scrollTop = caixaMensagens.scrollHeight;
    });
}