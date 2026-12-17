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
// Aqui só precisamos de um AnimationMixer para a reproduzir.
const relogio = new THREE.Clock();
let mixer = null;
let dobrarAction = null;
let estaDobrado = false;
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

    // Liga a animação de dobrar o guiador, se o .glb a trouxer.
    if (gltf.animations && gltf.animations.length > 0) {
      mixer = new THREE.AnimationMixer(modeloCarregado);
      const clipeDobrar =
        THREE.AnimationClip.findByName(gltf.animations, "Dobrar_Guiador") ||
        gltf.animations[0];
      dobrarAction = mixer.clipAction(clipeDobrar);
      dobrarAction.setLoop(THREE.LoopOnce);
      dobrarAction.clampWhenFinishing = true; // fica "parada" na pose final em vez de saltar para o início
      if (btnDobrar) btnDobrar.disabled = false;
      window.__debugDobrar = { mixer, dobrarAction, modeloCarregado, clipeDobrar };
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
    if (!dobrarAction) return;
    estaDobrado = !estaDobrado;
    // Em vez de reiniciar a ação (.reset()), só se inverte o sentido do
    // tempo (timeScale) e deixa-se continuar a partir de onde ficou -
    // assim "desdobrar" é mesmo o inverso de "dobrar", e não um salto.
    // Nota: ao terminar um LoopOnce, o Three.js marca a ação como
    // "enabled = false" (não só "paused"), por isso é preciso reativá-la
    // explicitamente antes de voltar a reproduzir - só repor "paused"
    // não chega e fazia com que só se conseguisse dobrar uma vez.
    dobrarAction.enabled = true;
    dobrarAction.paused = false;
    dobrarAction.timeScale = estaDobrado ? 1 : -1;
    dobrarAction.play();
    btnDobrar.textContent = estaDobrado ? "⤢ Desdobrar guiador" : "⤡ Dobrar guiador";
  });
}

// ---------- Loop de animação ----------
function animar() {
  requestAnimationFrame(animar);

  const delta = relogio.getDelta();
  if (mixer) mixer.update(delta);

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
