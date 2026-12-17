// cena3d.js
// Responsável por toda a lógica da cena 3D (Three.js) da página de detalhe.
// Carrega o modelo exportado do Blender (models/Trotinete.glb) e permite
// interação básica: rodar (drag), zoom (scroll), rotação automática e reset.

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const container = document.getElementById("cena3d-container");
const loadingEl = document.getElementById("loading-3d");

// ---------- Cena, câmara e renderer ----------
const scene = new THREE.Scene();
scene.background = null; // mantém o fundo em CSS (gradiente definido no style.css)

const camera = new THREE.PerspectiveCamera(
  40,
  container.clientWidth / container.clientHeight,
  0.1,
  100
);
camera.position.set(2.2, 1.4, 2.2);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setSize(container.clientWidth, container.clientHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
container.appendChild(renderer.domElement);

// ---------- Luzes ----------
const luzAmbiente = new THREE.AmbientLight(0xffffff, 0.9);
scene.add(luzAmbiente);

const luzDirecional = new THREE.DirectionalLight(0xffffff, 1.6);
luzDirecional.position.set(3, 5, 2);
scene.add(luzDirecional);

const luzPreenchimento = new THREE.DirectionalLight(0xffffff, 0.4);
luzPreenchimento.position.set(-3, 2, -2);
scene.add(luzPreenchimento);

// ---------- Controlos de órbita (rodar / zoom) ----------
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.4, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 1.2;
controls.maxDistance = 5;
controls.maxPolarAngle = Math.PI / 1.7; // evita ver o modelo "de baixo"
controls.update();

let modeloCarregado = null;
let rotacaoAutomatica = false;

// ---------- Animação de dobrar/desdobrar o guiador ----------
// A animação "Dobrar_Guiador" foi criada no Blender (keyframes na peça
// "03 | DIRECAO_VIRAR_GUIADOR_E_RODA", que já tinha agregado em si toda a
// coluna/guiador/garfo/roda da frente) e exportada dentro do próprio .glb.
//
// As duas poses (aberta/dobrada) são lidas diretamente da animação
// exportada do Blender (via um AnimationMixer temporário, só para avaliar
// a pose no instante inicial e final do clip) e depois interpoladas
// manualmente (slerp do quaternião) em cada frame, em vez de reproduzir a
// AnimationClip diretamente para a frente/trás. Isto porque o mecanismo
// de "LoopOnce + inverter timeScale" do Three.js revelou-se instável ao
// alternar repetidamente de sentido (a pose final acabava por ser
// reposta na pose inicial em vez de ficar "presa" nela), o que impedia
// dobrar mais do que uma vez.
const relogio = new THREE.Clock();
let noDirecao = null; // peça "03 | DIRECAO_VIRAR_GUIADOR_E_RODA"
let quatAberto = null;
let quatDobrado = null;
let progressoDobra = 0; // 0 = totalmente aberto, 1 = totalmente dobrado
let estaDobrado = false;
const VELOCIDADE_DOBRA = 1 / 0.8; // transição completa em ~0.8s
const btnDobrar = document.getElementById("btn-dobrar");

// ---------- Mudança de cor ----------
// O modelo exportado do Blender tem 8 materiais (pneus, jantes, luzes,
// ecrã, etc.), mas a "pintura" do corpo da trotinete está concentrada num
// único material - "01 | Grafite metalizado.002" - partilhado por dezenas
// de peças (chassis, guarda-lamas, raios das rodas, coluna, guiador...).
// Para mudar a cor, basta encontrar todas as peças que usam esse material
// e alterar a sua cor - os pneus, jantes e luzes mantêm-se inalterados.
const NOME_MATERIAL_CORPO = "01 | Grafite metalizado.002";
let materiaisCorpo = [];
let corAtual = "#1a1a1a"; // sincronizado com o swatch marcado como "ativo" no HTML

function aplicarCor(hex) {
  corAtual = hex;
  if (materiaisCorpo.length === 0) return; // o modelo ainda não carregou; aplica-se mais tarde
  const cor = new THREE.Color(hex);
  materiaisCorpo.forEach((material) => material.color.set(cor));
}

// ---------- Carregamento do modelo (.glb exportado do Blender) ----------
const loader = new GLTFLoader();
loader.load(
  "models/Trotinete.glb",
  (gltf) => {
    modeloCarregado = gltf.scene;

    // Centra e normaliza a escala do modelo na cena, independentemente
    // da escala/origem com que foi exportado do Blender.
    const caixa = new THREE.Box3().setFromObject(modeloCarregado);
    const centro = caixa.getCenter(new THREE.Vector3());
    const tamanho = caixa.getSize(new THREE.Vector3());
    const maiorEixo = Math.max(tamanho.x, tamanho.y, tamanho.z);
    const escala = 1.4 / maiorEixo;

    modeloCarregado.position.sub(centro);
    modeloCarregado.scale.setScalar(escala);

    // Identifica todas as peças que usam o material do corpo e clona o
    // material em cada uma (sem clonar, todas as peças partilhariam a
    // mesma instância de material e não haveria problema aqui, mas é boa
    // prática caso o material venha a ser reutilizado por outro objeto).
    modeloCarregado.traverse((filho) => {
      if (filho.isMesh && filho.material && filho.material.name === NOME_MATERIAL_CORPO) {
        filho.material = filho.material.clone();
        materiaisCorpo.push(filho.material);
      }
    });
    aplicarCor(corAtual); // garante que a cor fica sincronizada com o swatch ativo

    // Lê a pose aberta e a pose dobrada diretamente da animação exportada
    // do Blender, usando um AnimationMixer só para avaliar o início e o
    // fim do clip (nunca é usado para reproduzir a animação a direito).
    if (gltf.animations && gltf.animations.length > 0) {
      const mixerLeitura = new THREE.AnimationMixer(modeloCarregado);
      const clipeDobrar =
        THREE.AnimationClip.findByName(gltf.animations, "Dobrar_Guiador") ||
        gltf.animations[0];
      const acaoLeitura = mixerLeitura.clipAction(clipeDobrar);
      acaoLeitura.play();

      // Identifica a peça afetada pela animação (o pivô da direção).
      const nomePeca = clipeDobrar.tracks[0]?.name.split(".")[0];
      modeloCarregado.traverse((filho) => {
        if (nomePeca && filho.name === nomePeca) noDirecao = filho;
      });

      if (noDirecao) {
        acaoLeitura.time = 0;
        mixerLeitura.update(0);
        quatAberto = noDirecao.quaternion.clone();

        acaoLeitura.time = clipeDobrar.duration;
        mixerLeitura.update(0);
        quatDobrado = noDirecao.quaternion.clone();

        noDirecao.quaternion.copy(quatAberto); // repõe a pose aberta antes de mostrar a cena
        if (btnDobrar) btnDobrar.disabled = false;
      }
      window.__debugDobrar2 = { noDirecao, quatAberto, quatDobrado, getProgresso: () => progressoDobra, getEstaDobrado: () => estaDobrado };
    }

    scene.add(modeloCarregado);
    loadingEl.style.display = "none";
  },
  undefined,
  (erro) => {
    console.error("Erro ao carregar Trotinete.glb:", erro);
    loadingEl.textContent =
      "Não foi possível carregar o modelo 3D. (A abrir via file:// o navegador bloqueia o carregamento — usa um servidor local, ex: Live Server / python -m http.server)";
  }
);

// ---------- Seletor de cor (liga os swatches do painel de informação à cena 3D) ----------
document.querySelectorAll(".swatch").forEach((swatch) => {
  swatch.addEventListener("click", () => {
    document.querySelectorAll(".swatch").forEach((s) => s.classList.remove("ativo"));
    swatch.classList.add("ativo");
    aplicarCor(swatch.dataset.cor);
  });
});

// ---------- Botões de teste (etapa de Interação, versão inicial) ----------
document.getElementById("btn-rodar").addEventListener("click", () => {
  rotacaoAutomatica = !rotacaoAutomatica;
});

document.getElementById("btn-reset").addEventListener("click", () => {
  camera.position.set(2.2, 1.4, 2.2);
  controls.target.set(0, 0.4, 0);
  controls.update();
});

if (btnDobrar) {
  btnDobrar.addEventListener("click", () => {
    if (!noDirecao) return;
    // Só se inverte o alvo do progresso (0 = aberto, 1 = dobrado); a
    // interpolação em si acontece no loop de animação, a cada frame,
    // partindo sempre de onde o progresso ficou - por isso "desdobrar"
    // é mesmo o inverso de "dobrar", e pode repetir-se infinitas vezes.
    estaDobrado = !estaDobrado;
    btnDobrar.textContent = estaDobrado ? "⤢ Desdobrar guiador" : "⤡ Dobrar guiador";
  });
}

// ---------- Loop de animação ----------
function animar() {
  requestAnimationFrame(animar);

  const delta = relogio.getDelta();

  if (noDirecao && quatAberto && quatDobrado) {
    const alvo = estaDobrado ? 1 : 0;
    if (progressoDobra !== alvo) {
      const direcao = Math.sign(alvo - progressoDobra);
      progressoDobra = THREE.MathUtils.clamp(
        progressoDobra + direcao * VELOCIDADE_DOBRA * delta,
        0,
        1
      );
      noDirecao.quaternion.slerpQuaternions(quatAberto, quatDobrado, progressoDobra);
    }
  }

  if (rotacaoAutomatica && modeloCarregado) {
    modeloCarregado.rotation.y += 0.01;
  }

  controls.update();
  renderer.render(scene, camera);
}
animar();

// ---------- Responsividade ----------
window.addEventListener("resize", () => {
  camera.aspect = container.clientWidth / container.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(container.clientWidth, container.clientHeight);
});
