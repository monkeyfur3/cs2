import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone as cloneSkeleton } from "three/addons/utils/SkeletonUtils.js";

const gameHost = document.getElementById("game");
const startScreen = document.getElementById("start-screen");
const endScreen = document.getElementById("end-screen");
const startButton = document.getElementById("start-button");
const restartButton = document.getElementById("restart-button");
const ammoLabel = document.getElementById("ammo");
const healthLabel = document.getElementById("health");
const statusLabel = document.getElementById("status");
const scoreLabel = document.getElementById("score");
const survivalLabel = document.getElementById("survival-time");
const killFeed = document.getElementById("kill-feed");
const radarCanvas = document.getElementById("radar-canvas");
const damageIndicator = document.getElementById("damage-indicator");
const sensitivitySlider = document.getElementById("sensitivity-slider");
const sensitivityValue = document.getElementById("sensitivity-value");

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xb1b5a8);
scene.fog = new THREE.Fog(0xa8ada1, 35, 72);

const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.1, 120);
camera.position.set(0, 1.7, 17);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
gameHost.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xf2f1df, 0x62675d, 2.8));
const sun = new THREE.DirectionalLight(0xfff4d6, 2.8);
sun.position.set(-12, 24, 10);
sun.castShadow = true;
sun.shadow.bias = -0.0004;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -30;
sun.shadow.camera.right = 30;
sun.shadow.camera.top = 30;
sun.shadow.camera.bottom = -30;
scene.add(sun);

const world = new THREE.Group();
scene.add(world);
const obstacles = [];
const sceneCollisionMeshes = [];
const enemies = [];
const keys = {};
let floor = null;
const ENEMY_WAVE_INTERVAL = 30_000;
const FIRST_ENEMY_WAVE_DELAY = 5_000;
const ENEMIES_PER_WAVE = 6;
const CLEAR_RESPAWN_DELAY = 5_000;
const MIN_SPAWN_DISTANCE_FROM_PLAYER = 18;
const MIN_SPAWN_DISTANCE_BETWEEN_ENEMIES = 8;
const ROAD_SPAWN_POINTS = [
  [-20, -20], [-14, -20], [-7, -20], [0, -20], [7, -20], [14, -20], [20, -20],
  [-20, -13], [-10, -13], [0, -13], [10, -13], [20, -13],
  [-20,  -7], [-13,  -7], [-7,  -7], [7,  -7], [13,  -7], [20,  -7],
  [-20,   0], [-13,   0], [13,   0], [20,   0],
  [-20,   7], [-13,   7], [-7,   7], [7,   7], [13,   7], [20,   7],
  [-20,  13], [-10,  13], [0,  13], [10,  13], [20,  13],
  [-20,  20], [-14,  20], [-7,  20], [0,  20], [7,  20], [14,  20], [20,  20],
];
let yaw = 0;
let pitch = 0;
let health = 100;
let ammo = 30;
let reserve = 90;
let score = 0;
let playing = false;
let reloading = false;
let lastShot = 0;
let lastEnemyShot = 0;
let nextEnemyWaveAt = 0;
let clearRespawnAt = 0;
let survivalStartedAt = 0;
let spread = 0;
let previousMovement = new THREE.Vector3();
let currentWeapon = "rifle";
let smokeCount = 3;
let audioContext = null;
let mouseSensitivity = 1;

const mat = {
  concrete: new THREE.MeshStandardMaterial({ color: 0x777b72, roughness: 0.92 }),
  concreteDark: new THREE.MeshStandardMaterial({ color: 0x545950, roughness: 0.9 }),
  sand: new THREE.MeshStandardMaterial({ color: 0x989180, roughness: 1 }),
  metal: new THREE.MeshStandardMaterial({ color: 0x353932, roughness: 0.55, metalness: 0.35 }),
  green: new THREE.MeshStandardMaterial({ color: 0x4a5142, roughness: 0.8 }),
  cream: new THREE.MeshStandardMaterial({ color: 0xb3aa90, roughness: 0.95 }),
  wood: new THREE.MeshStandardMaterial({ color: 0x8a7458, roughness: 0.82 }),
  blue: new THREE.MeshStandardMaterial({ color: 0x617786, roughness: 0.72 }),
  red: new THREE.MeshStandardMaterial({ color: 0x8a5b4d, roughness: 0.72 }),
  enemy: new THREE.MeshStandardMaterial({ color: 0x585b50, roughness: 0.75 }),
  visor: new THREE.MeshStandardMaterial({ color: 0x1a211d, roughness: 0.25, metalness: 0.5 }),
};

const assetRoot = "./assets/kenney_city-kit-industrial_2.0/Models/GLB format/";
const modelLoader = new GLTFLoader();
const loadedModels = new Map();
let enemyTemplate = null;
let enemyWalkClip = null;
let enemyAttackClip = null;

async function loadEnemyModel() {
  const gltf = await modelLoader.loadAsync("./assets/people2.glb");
  enemyTemplate = gltf.scene;
  enemyTemplate.updateMatrixWorld(true);

  const bounds = new THREE.Box3().setFromObject(enemyTemplate);
  const size = bounds.getSize(new THREE.Vector3());
  const targetHeight = 2.25;
  enemyTemplate.scale.setScalar(targetHeight / Math.max(size.y, 0.001));
  enemyTemplate.updateMatrixWorld(true);

  enemyWalkClip = THREE.AnimationClip.findByName(gltf.animations, "walk");
  enemyAttackClip = THREE.AnimationClip.findByName(gltf.animations, "attack");

  enemyTemplate.traverse((child) => {
    if (!child.isMesh) return;
    child.castShadow = true;
    child.receiveShadow = true;
  });
}

async function loadIndustrialModel(name) {
  if (loadedModels.has(name)) return loadedModels.get(name).clone(true);
  const gltf = await modelLoader.loadAsync(`${assetRoot}${name}.glb`);
  const root = gltf.scene;
  root.traverse((child) => {
    if (!child.isMesh) return;
    child.castShadow = true;
    child.receiveShadow = true;
    const materials = Array.isArray(child.material) ? child.material : [child.material];
    for (const material of materials) {
      if (!material) continue;
      material.color.set(0xffffff);
      if (material.map) {
        material.map.colorSpace = THREE.SRGBColorSpace;
        material.map.needsUpdate = true;
      }
    }
  });
  loadedModels.set(name, root);
  return root.clone(true);
}

async function addIndustrialModel(name, x, z, targetWidth, targetHeight, targetDepth, rotationY = 0) {
  const model = await loadIndustrialModel(name);
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model);
  const size = bounds.getSize(new THREE.Vector3());
  const scale = new THREE.Vector3(
    targetWidth / Math.max(size.x, 0.001),
    targetHeight / Math.max(size.y, 0.001),
    targetDepth / Math.max(size.z, 0.001)
  );
  model.scale.copy(scale);
  model.rotation.y = rotationY;
  model.position.set(x, 0, z);
  world.add(model);

  const collider = new THREE.Mesh(
    new THREE.BoxGeometry(targetWidth, targetHeight, targetDepth),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  collider.visible = false;
  collider.position.set(x, targetHeight / 2, z);
  collider.rotation.y = rotationY;
  world.add(collider);
  obstacles.push(collider);
  return model;
}

function box(w, h, d, material, x, y, z, collidable = true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  world.add(mesh);
  if (collidable) obstacles.push(mesh);
  return mesh;
}

function createWorld() {
  floor = new THREE.Mesh(new THREE.PlaneGeometry(50, 50), mat.sand);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  world.add(floor);

  // Kenney City Kit Industrial props
  addIndustrialModel("building-d", -21.5, 21.5, 6, 4.5, 6, 0);
  addIndustrialModel("building-f", 21.5, 21.5, 6, 5, 6, Math.PI);
  addIndustrialModel("building-k", -21.5, -21.5, 6, 4, 6, 0);
  addIndustrialModel("building-l", 21.5, -21.5, 6, 4.8, 6, Math.PI);

  addIndustrialModel("shipping-container-a", -18, -14, 5.2, 2.4, 2.6, Math.PI / 2);
  addIndustrialModel("shipping-container-b", -21.5, -12.5, 5.2, 2.4, 2.6, 0);
  addIndustrialModel("shipping-container-c", 18, 14, 5.2, 2.4, 2.6, Math.PI / 2);
  addIndustrialModel("shipping-container-a", 21.5, 12.5, 5.2, 2.4, 2.6, 0);

  addIndustrialModel("detail-tank-large", -13.5, -20, 3.2, 4.5, 3.2, 0);
  addIndustrialModel("water-tower", 13.5, 20, 3.8, 6.5, 3.8, 0);
  addIndustrialModel("chimney-medium", -21.5, 5, 1.8, 5.5, 1.8, 0);
  addIndustrialModel("chimney-small", 21.5, -5, 1.6, 4.2, 1.6, 0);

  // Outer perimeter
  box(50, 4, 1, mat.cream, 0, 2, -25);
  box(50, 4, 1, mat.cream, 0, 2, 25);
  box(1, 4, 50, mat.cream, -25, 2, 0);
  box(1, 4, 50, mat.cream, 25, 2, 0);

  // Mid lane: a long lane with a low crossover and angled cover.
  box(1.4, 3.4, 15, mat.concreteDark, -7.5, 1.7, 1);
  box(1.4, 3.4, 15, mat.concreteDark, 7.5, 1.7, 1);
  box(7, 1.15, 2.2, mat.wood, 0, 0.575, 7);
  box(7, 1.15, 2.2, mat.wood, 0, 0.575, -7);
  box(2.2, 2.8, 7, mat.concreteDark, 0, 1.4, 0);

  // A bomb site: open platform, wall cover and two stacked crate positions.
  box(15, 3.2, 1.2, mat.cream, -17.5, 1.6, -11);
  box(1.2, 3.2, 12, mat.cream, -10, 1.6, -17);
  box(4.2, 2.2, 4.2, mat.wood, -17.5, 1.1, -17);
  box(4.2, 2.2, 4.2, mat.wood, -21.2, 1.1, -12.8);
  box(3.2, 3.6, 3.2, mat.blue, -13.5, 1.8, -20);
  box(3.2, 1.8, 3.2, mat.metal, -13.5, 4.5, -20);

  // B bomb site: narrower entry, double doorway and defensive crates.
  box(14, 3.2, 1.2, mat.cream, 17.5, 1.6, 11);
  box(1.2, 3.2, 13, mat.cream, 10, 1.6, 17);
  box(4.2, 2.2, 4.2, mat.wood, 17.5, 1.1, 17);
  box(4.2, 2.2, 4.2, mat.red, 21.2, 1.1, 12.8);
  box(3.2, 3.6, 3.2, mat.metal, 13.5, 1.8, 20);
  box(3.2, 1.8, 3.2, mat.wood, 13.5, 4.5, 20);

  // Spawn-side cover and extra routes.
  box(9, 2.3, 1.2, mat.concreteDark, -19.5, 1.15, 20);
  box(1.2, 2.3, 7, mat.concreteDark, -15, 1.15, 16);
  box(9, 2.3, 1.2, mat.concreteDark, 19.5, 1.15, -20);
  box(1.2, 2.3, 7, mat.concreteDark, 15, 1.15, -16);

  // Tactical crate clusters
  for (const [x, z, matType] of [
    [-20, 8, mat.wood], [-21.5, 5, mat.wood], [-18, -3, mat.blue],
    [20, -8, mat.wood], [21.5, -5, mat.wood], [18, 3, mat.red],
  ]) box(2.8, 1.8, 2.8, matType, x, 0.9, z);

  // Flat site markings
  const siteA = new THREE.Mesh(
    new THREE.RingGeometry(2.3, 2.5, 32),
    new THREE.MeshBasicMaterial({ color: 0xc1b55f, side: THREE.DoubleSide })
  );
  siteA.rotation.x = -Math.PI / 2;
  siteA.position.set(-17.5, 0.018, -17);
  world.add(siteA);

  const siteB = new THREE.Mesh(
    new THREE.RingGeometry(2.3, 2.5, 32),
    new THREE.MeshBasicMaterial({ color: 0x9fae73, side: THREE.DoubleSide })
  );
  siteB.rotation.x = -Math.PI / 2;
  siteB.position.set(17.5, 0.018, 17);
  world.add(siteB);
}

async function loadSceneModel() {
  try {
    const gltf = await modelLoader.loadAsync("./assets/scene.glb");
    const sceneModel = gltf.scene;

    sceneModel.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(sceneModel);
    const size = bounds.getSize(new THREE.Vector3());
    const horizontalScale = 96 / Math.max(size.x, size.z, 0.001);
    const targetBuildingHeight = 6.75;
    const verticalScale = targetBuildingHeight / Math.max(size.y, 0.001);

    sceneModel.scale.set(horizontalScale, verticalScale, horizontalScale);
    sceneModel.updateMatrixWorld(true);
    const scaledBounds = new THREE.Box3().setFromObject(sceneModel);
    const scaledCenter = scaledBounds.getCenter(new THREE.Vector3());
    sceneModel.position.set(-scaledCenter.x, -scaledBounds.min.y, -scaledCenter.z);

    sceneModel.traverse((child) => {
      if (!child.isMesh) return;
      child.castShadow = true;
      child.receiveShadow = true;
      if (child.material) {
        const materials = Array.isArray(child.material) ? child.material : [child.material];
        for (const material of materials) {
          if (!material) continue;
          material.color.set(0xffffff);
          if (material.map) {
            material.map.colorSpace = THREE.SRGBColorSpace;
            material.map.needsUpdate = true;
          }
        }
      }
      sceneCollisionMeshes.push(child);
    });

    floor = new THREE.Mesh(
      new THREE.PlaneGeometry(50, 50),
      mat.sand
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.02;
    floor.receiveShadow = true;
    world.add(floor);
    world.add(sceneModel);

    for (const [w, d, x, z] of [
      [50, 1, 0, -25],
      [50, 1, 0, 25],
      [1, 50, -25, 0],
      [1, 50, 25, 0],
    ]) {
      const boundary = new THREE.Mesh(
        new THREE.BoxGeometry(w, 4, d),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      boundary.visible = false;
      boundary.position.set(x, 2, z);
      world.add(boundary);
      obstacles.push(boundary);
    }

    statusLabel.textContent = "場景載入完成";
  } catch (error) {
    console.error("Failed to load scene.glb:", error);
    createWorld();
    statusLabel.textContent = "場景載入失敗，使用備援地圖";
  }
}

function createEnemy(x, z) {
  const enemy = new THREE.Group();
  enemy.position.set(x, 0, z);
  enemy.userData.health = 100;
  enemy.userData.hitFlash = 0;
  enemy.userData.speed = THREE.MathUtils.randFloat(1.05, 1.35);
  enemy.userData.strafeSign = Math.random() < 0.5 ? -1 : 1;
  enemy.userData.strafeTimer = THREE.MathUtils.randFloat(1.2, 3.2);
  enemy.userData.nextShotAt = 0;

  if (enemyTemplate) {
    const model = cloneSkeleton(enemyTemplate);
    model.traverse((child) => {
      if (!child.isMesh) return;
      child.userData.enemy = enemy;
      child.userData.hitPart = "body";
    });
    enemy.add(model);

    const mixer = new THREE.AnimationMixer(model);
    enemy.userData.mixer = mixer;
    enemy.userData.action = null;
    if (enemyWalkClip) {
      const walkAction = mixer.clipAction(enemyWalkClip);
      walkAction.play();
      enemy.userData.action = walkAction;
    }
  } else {
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.52, 1.05, 4, 8), mat.enemy);
    body.position.y = 1.18;
    body.castShadow = true;
    body.userData.hitPart = "body";
    body.userData.enemy = enemy;
    enemy.add(body);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 8), mat.enemy);
    head.position.y = 2.25;
    head.castShadow = true;
    head.userData.hitPart = "head";
    head.userData.enemy = enemy;
    enemy.add(head);
  }

  scene.add(enemy);
  enemies.push(enemy);
  return enemy;
}

function spawnEnemies() {
  const startingPositions = [
    [-22, -22], [-8, -22], [8, -22], [22, -22],
    [-22,   8], [22,   8],
    [-22,  22], [-8,  22], [8,  22], [22,  22],
  ];
  for (const [x, z] of startingPositions) {
    const playerDistance = Math.hypot(x - camera.position.x, z - camera.position.z);
    if (playerDistance < MIN_SPAWN_DISTANCE_FROM_PLAYER) continue;
    const enemyDistance = enemies.reduce(
      (minimum, enemy) => Math.min(minimum, Math.hypot(x - enemy.position.x, z - enemy.position.z)),
      Infinity
    );
    if (enemyDistance < MIN_SPAWN_DISTANCE_BETWEEN_ENEMIES) continue;
    if (!circleHits(x, z, 0.8) && !pointInsideSceneModel(x, z, 0.8)) {
      createEnemy(x, z);
    }
  }
}

function findRandomSpawnPosition() {
  let fallback = null;
  let bestScore = -Infinity;

  const shuffledPoints = [...ROAD_SPAWN_POINTS].sort(() => Math.random() - 0.5);
  for (const [pointX, pointZ] of shuffledPoints) {
    const x = THREE.MathUtils.clamp(pointX + THREE.MathUtils.randFloat(-1.2, 1.2), -22, 22);
    const z = THREE.MathUtils.clamp(pointZ + THREE.MathUtils.randFloat(-1.2, 1.2), -22, 22);
    if (circleHits(x, z, 0.8) || pointInsideSceneModel(x, z, 0.8)) continue;

    const playerDistance = Math.hypot(x - camera.position.x, z - camera.position.z);
    if (playerDistance < MIN_SPAWN_DISTANCE_FROM_PLAYER) continue;
    const enemyDistance = enemies.reduce(
      (minimum, enemy) => Math.min(minimum, Math.hypot(x - enemy.position.x, z - enemy.position.z)),
      Infinity
    );
    const spawnQuality = Math.min(playerDistance / MIN_SPAWN_DISTANCE_FROM_PLAYER, enemyDistance / MIN_SPAWN_DISTANCE_BETWEEN_ENEMIES);

    if (spawnQuality > bestScore) {
      fallback = new THREE.Vector2(x, z);
      bestScore = spawnQuality;
    }
    if (enemyDistance >= MIN_SPAWN_DISTANCE_BETWEEN_ENEMIES) return new THREE.Vector2(x, z);
  }

  for (let attempt = 0; attempt < 250; attempt++) {
    const verticalRoad = Math.random() < 0.5;
    const verticalLanes = [-20, -13, 0, 13, 20];
    const horizontalLanes = [-20, -13, 0, 13, 20];
    const x = verticalRoad
      ? verticalLanes[Math.floor(Math.random() * verticalLanes.length)] + THREE.MathUtils.randFloat(-1.2, 1.2)
      : THREE.MathUtils.randFloat(-22, 22);
    const z = verticalRoad
      ? THREE.MathUtils.randFloat(-22, 22)
      : horizontalLanes[Math.floor(Math.random() * horizontalLanes.length)] + THREE.MathUtils.randFloat(-1.2, 1.2);

    if (circleHits(x, z, 0.8) || pointInsideSceneModel(x, z, 0.8)) continue;

    const playerDistance = Math.hypot(x - camera.position.x, z - camera.position.z);
    if (playerDistance < MIN_SPAWN_DISTANCE_FROM_PLAYER) continue;
    const enemyDistance = enemies.reduce(
      (minimum, enemy) => Math.min(minimum, Math.hypot(x - enemy.position.x, z - enemy.position.z)),
      Infinity
    );
    const spawnQuality = Math.min(playerDistance / MIN_SPAWN_DISTANCE_FROM_PLAYER, enemyDistance / MIN_SPAWN_DISTANCE_BETWEEN_ENEMIES);

    if (spawnQuality > bestScore) {
      fallback = new THREE.Vector2(x, z);
      bestScore = spawnQuality;
    }
    if (enemyDistance >= MIN_SPAWN_DISTANCE_BETWEEN_ENEMIES) return new THREE.Vector2(x, z);
  }

  return fallback;
}

function spawnReinforcements(count) {
  for (let i = 0; i < count; i++) {
    const position = findRandomSpawnPosition();
    if (!position) {
      console.error("Unable to find a clear position for enemy reinforcements.");
      break;
    }
    createEnemy(position.x, position.y);
  }
  statusLabel.textContent = `${enemies.length} HOSTILES // REINFORCEMENTS`;
  updateHud();
}

function createWeapon() {
  const weapon = new THREE.Group();
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 1.05), mat.metal);
  receiver.position.set(0.25, -0.28, -0.72);
  weapon.add(receiver);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.95, 10), mat.metal);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0.25, -0.24, -1.5);
  weapon.add(barrel);
  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.3, 0.58), mat.green);
  stock.position.set(0.25, -0.35, -0.05);
  weapon.add(stock);
  weapon.position.set(0.15, -0.12, -0.12);
  camera.add(weapon);
  scene.add(camera);
  return weapon;
}

const weapon = createWeapon();
spawnEnemies();
loadSceneModel();
void initializeEnemies();

async function initializeEnemies() {
  try {
    await loadEnemyModel();
    const currentEnemies = enemies.map((enemy) => ({
      x: enemy.position.x,
      z: enemy.position.z,
      health: enemy.userData.health,
    }));
    for (const enemy of enemies) scene.remove(enemy);
    enemies.length = 0;
    for (const enemy of currentEnemies) {
      const upgraded = createEnemy(enemy.x, enemy.z);
      upgraded.userData.health = enemy.health;
    }
    statusLabel.textContent = `${enemies.length} HOSTILES`;
    updateHud();
  } catch (error) {
    console.error("Failed to load enemy model:", error);
    statusLabel.textContent = "敵人模型載入失敗，使用備用模型";
  }
}

function updateHud() {
  ammoLabel.textContent = String(ammo).padStart(2, "0");
  reserve = Math.max(0, reserve);
  ammoLabel.nextElementSibling.textContent = `/ ${reserve}`;
  healthLabel.textContent = String(Math.max(0, health)).padStart(3, "0");
  scoreLabel.textContent = `SCORE ${String(score).padStart(6, "0")}`;
}

function updateCrosshair() {
  const gap = 8 + spread * 1.25;
  const crosshair = document.getElementById("crosshair");
  crosshair.style.setProperty("--crosshair-gap", `${gap}px`);
  const left = crosshair.children[0];
  const right = crosshair.children[1];
  const top = crosshair.children[2];
  const bottom = crosshair.children[3];
  left.style.right = "auto";
  left.style.left = `${17 - gap - 7}px`;
  right.style.left = "auto";
  right.style.right = `${17 - gap - 7}px`;
  top.style.bottom = "auto";
  top.style.top = `${17 - gap - 7}px`;
  bottom.style.top = "auto";
  bottom.style.bottom = `${17 - gap - 7}px`;
}

function setWeapon(weaponName) {
  currentWeapon = weaponName;
  if (weaponName === "knife") {
    statusLabel.textContent = "KNIFE";
  } else {
    statusLabel.textContent = `${enemies.length} HOSTILES`;
  }
  weapon.visible = weaponName === "rifle";
  updateHud();
}

function throwSmoke() {
  if (!playing || smokeCount <= 0) return;
  smokeCount--;
  statusLabel.textContent = `SMOKE ${smokeCount}`;
  const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
  const position = camera.position.clone().add(forward.multiplyScalar(8));
  position.y = 1.8;
  const smoke = new THREE.Mesh(
    new THREE.SphereGeometry(2.8, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0xaeb3a5, transparent: true, opacity: 0.72, depthWrite: false })
  );
  smoke.position.copy(position);
  scene.add(smoke);
  setTimeout(() => {
    smoke.material.opacity = 0.35;
  }, 7000);
  setTimeout(() => {
    scene.remove(smoke);
    smoke.geometry.dispose();
    smoke.material.dispose();
  }, 12000);
}

function addKillFeed(isHeadshot) {
  const entry = document.createElement("div");
  entry.className = "kill-entry";
  entry.innerHTML = `<b>PLAYER</b> ${isHeadshot ? "✦ HEADSHOT" : "RIFLE"} <span>HOSTILE</span>`;
  killFeed.prepend(entry);
  while (killFeed.children.length > 5) killFeed.lastElementChild.remove();
  setTimeout(() => entry.remove(), 4200);
}

function showDamageIndicator(enemy) {
  const delta = enemy.position.clone().sub(camera.position);
  const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
  const dot = forward.dot(delta.clone().normalize());
  damageIndicator.classList.add("hit");
  if (dot < -0.25) damageIndicator.style.transform = "rotate(180deg)";
  else damageIndicator.style.transform = "none";
  setTimeout(() => damageIndicator.classList.remove("hit"), 220);
}

function updateRadar() {
  if (!radarCanvas) return;
  const ctx = radarCanvas.getContext("2d");
  ctx.clearRect(0, 0, 180, 180);
  ctx.fillStyle = "rgba(60, 66, 58, 0.42)";
  ctx.beginPath();
  ctx.arc(90, 90, 84, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(216, 212, 189, 0.3)";
  ctx.beginPath();
  ctx.moveTo(90, 6); ctx.lineTo(90, 174);
  ctx.moveTo(6, 90); ctx.lineTo(174, 90);
  ctx.stroke();

  ctx.save();
  ctx.translate(90, 90);
  ctx.rotate(-yaw);
  ctx.fillStyle = "#eef0e7";
  ctx.beginPath();
  ctx.moveTo(0, -7); ctx.lineTo(5, 5); ctx.lineTo(-5, 5); ctx.closePath();
  ctx.fill();
  for (const enemy of enemies) {
    const dx = THREE.MathUtils.clamp((enemy.position.x - camera.position.x) * 3.2, -75, 75);
    const dz = THREE.MathUtils.clamp((enemy.position.z - camera.position.z) * 3.2, -75, 75);
    ctx.fillStyle = "#d56b5e";
    ctx.beginPath();
    ctx.arc(dx, dz, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function tone(frequency, duration, volume = 0.04, type = "square") {
  if (!audioContext) return;
  const osc = audioContext.createOscillator();
  const gain = audioContext.createGain();
  osc.type = type;
  osc.frequency.value = frequency;
  gain.gain.setValueAtTime(volume, audioContext.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + duration);
  osc.connect(gain).connect(audioContext.destination);
  osc.start();
  osc.stop(audioContext.currentTime + duration);
}

function makeImpact(point) {
  const impact = new THREE.Mesh(
    new THREE.RingGeometry(0.025, 0.09, 8),
    new THREE.MeshBasicMaterial({ color: 0xe6d9a6, side: THREE.DoubleSide })
  );
  impact.position.copy(point);
  impact.lookAt(camera.position);
  scene.add(impact);
  setTimeout(() => scene.remove(impact), 90);
}

function reload() {
  if (reloading || ammo === 30 || reserve === 0) return;
  reloading = true;
  statusLabel.textContent = "RELOADING";
  tone(180, 0.08, 0.025);
  setTimeout(() => {
    const needed = 30 - ammo;
    const taken = Math.min(needed, reserve);
    ammo += taken;
    reserve -= taken;
    reloading = false;
    statusLabel.textContent = enemies.length ? `${enemies.length} HOSTILES` : "CLEAR";
    updateHud();
  }, 900);
}

function shoot() {
  if (!playing || reloading) return;
  if (currentWeapon === "knife") {
    const now = performance.now();
    if (now - lastShot < 420) return;
    lastShot = now;
    tone(210, 0.08, 0.04, "triangle");
    const knifeTargets = [];
    for (const enemy of enemies) enemy.traverse((child) => {
      if (child.isMesh) knifeTargets.push(child);
    });
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
    raycaster.far = 2.2;
    const hit = raycaster.intersectObjects(knifeTargets, false)[0];
    if (hit?.object.userData.enemy) {
      const enemy = hit.object.userData.enemy;
      enemy.userData.health -= 100;
      if (enemy.userData.health <= 0) {
        score += 300;
        scene.remove(enemy);
        enemies.splice(enemies.indexOf(enemy), 1);
        addKillFeed(false);
        if (enemies.length === 0) clearRespawnAt = performance.now() + CLEAR_RESPAWN_DELAY;
      }
      updateHud();
    }
    weapon.position.z += 0.16;
    setTimeout(() => weapon.position.z -= 0.16, 90);
    return;
  }
  const now = performance.now();
  if (now - lastShot < 110) return;
  if (ammo <= 0) {
    reload();
    return;
  }

  lastShot = now;
  ammo--;
  spread = Math.min(6.5, spread + 1.25);
  updateCrosshair();
  updateHud();
  tone(85, 0.07, 0.09, "sawtooth");
  weapon.position.z += 0.09;
  setTimeout(() => weapon.position.z -= 0.09, 55);

  const raycaster = new THREE.Raycaster();
  const spreadAngle = spread * 0.0028;
  const spreadX = THREE.MathUtils.randFloatSpread(spreadAngle);
  const spreadY = THREE.MathUtils.randFloatSpread(spreadAngle);
  raycaster.setFromCamera(new THREE.Vector2(spreadX, spreadY), camera);
  const targets = [];
  for (const enemy of enemies) enemy.traverse((child) => {
    if (child.isMesh) targets.push(child);
  });
  const enemyHits = raycaster.intersectObjects(targets, false);

  if (enemyHits.length) {
    const hitObject = enemyHits[0].object;
    const enemy = hitObject.userData.enemy;
    if (!enemy) return;
    const localHit = enemy.worldToLocal(enemyHits[0].point.clone());
    const isHeadshot = hitObject.userData.hitPart === "head" || localHit.y > 1.78;
    enemy.userData.health -= isHeadshot ? 100 : 34;
    makeImpact(enemyHits[0].point);
    tone(isHeadshot ? 95 : 55, 0.05, isHeadshot ? 0.07 : 0.05);
    if (enemy.userData.health <= 0) {
      score += isHeadshot ? 650 : 500;
      scene.remove(enemy);
      enemies.splice(enemies.indexOf(enemy), 1);
      addKillFeed(isHeadshot);
      if (enemies.length === 0) {
        clearRespawnAt = performance.now() + CLEAR_RESPAWN_DELAY;
        statusLabel.textContent = "CLEAR // NEW WAVE 5";
      } else {
        statusLabel.textContent = `${enemies.length} HOSTILES`;
      }
    }
  } else {
    const allHits = raycaster.intersectObjects([...obstacles, ...sceneCollisionMeshes, floor], false);
    if (allHits.length) makeImpact(allHits[0].point);
  }
  updateHud();
}

function circleHits(x, z, radius = 0.55, origin = null) {
  for (const wall of obstacles) {
    const box3 = new THREE.Box3().setFromObject(wall);
    if (x + radius > box3.min.x && x - radius < box3.max.x &&
        z + radius > box3.min.z && z - radius < box3.max.z) return true;
  }

  if (sceneCollisionMeshes.length) {
    const rayOrigin = origin || camera.position;
    const start = new THREE.Vector3(rayOrigin.x, 1.7, rayOrigin.z);
    const end = new THREE.Vector3(x, 1.7, z);
    const direction = end.clone().sub(start);
    const distance = direction.length();
    if (distance > 0) {
      direction.normalize();
      const raycaster = new THREE.Raycaster(start, direction, 0, distance + radius);
      if (raycaster.intersectObjects(sceneCollisionMeshes, false).length) return true;
    }
  }
  return false;
}

function pointInsideSceneModel(x, z, radius = 0.7) {
  if (!sceneCollisionMeshes.length) return false;
  const ray = new THREE.Raycaster(
    new THREE.Vector3(x, 20, z),
    new THREE.Vector3(0, -1, 0),
    0,
    40
  );
  const hits = ray.intersectObjects(sceneCollisionMeshes, false);
  if (!hits.length) return false;
  return hits.some((hit) => hit.point.y > 0.25);
}

function movePlayer(delta) {
  const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
  const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const movement = new THREE.Vector3();
  if (keys.KeyW) movement.add(forward);
  if (keys.KeyS) movement.sub(forward);
  if (keys.KeyD) movement.add(right);
  if (keys.KeyA) movement.sub(right);
  if (movement.lengthSq() === 0) {
    spread = Math.max(0, spread - 5.5 * delta);
    previousMovement.multiplyScalar(0.82);
    updateCrosshair();
    return;
  }

  movement.normalize();
  const directionChanged = previousMovement.lengthSq() > 0 &&
    movement.dot(previousMovement.normalize()) < -0.15;
  const speed = currentWeapon === "knife" ? 7.4 : keys.ShiftLeft ? 3.2 : 5.2;
  spread = directionChanged ? Math.max(0, spread - 7 * delta) : Math.min(6.5, spread + 7.5 * delta);
  previousMovement.copy(movement);
  updateCrosshair();
  const nextX = camera.position.x + movement.x * speed * delta;
  const nextZ = camera.position.z + movement.z * speed * delta;
  if (!circleHits(nextX, camera.position.z)) camera.position.x = THREE.MathUtils.clamp(nextX, -23.5, 23.5);
  if (!circleHits(camera.position.x, nextZ)) camera.position.z = THREE.MathUtils.clamp(nextZ, -23.5, 23.5);
}

function updateEnemies(delta) {
  const now = performance.now();
  for (const enemy of [...enemies]) {
    const toPlayer = camera.position.clone().sub(enemy.position);
    toPlayer.y = 0;
    const distance = toPlayer.length();
    const direction = toPlayer.normalize();
    const lookYaw = Math.atan2(direction.x, direction.z);
    const yawDifference = Math.atan2(
      Math.sin(lookYaw - enemy.rotation.y),
      Math.cos(lookYaw - enemy.rotation.y)
    );
    enemy.rotation.y += yawDifference * Math.min(1, delta * 5);

    const mixer = enemy.userData.mixer;
    if (mixer) {
      mixer.update(delta);
      const wantedClip = distance > 8 ? enemyWalkClip : enemyAttackClip;
      if (wantedClip) {
        const wantedAction = mixer.clipAction(wantedClip);
        if (enemy.userData.action !== wantedAction) {
          enemy.userData.action?.fadeOut(0.18);
          wantedAction.reset().fadeIn(0.18).play();
          enemy.userData.action = wantedAction;
        }
      }
    }

    enemy.userData.strafeTimer -= delta;
    if (enemy.userData.strafeTimer <= 0) {
      enemy.userData.strafeTimer = THREE.MathUtils.randFloat(1.2, 3.2);
      if (Math.random() < 0.35) enemy.userData.strafeSign *= -1;
    }

    const separation = new THREE.Vector3();
    for (const other of enemies) {
      if (other === enemy) continue;
      const offset = enemy.position.clone().sub(other.position);
      offset.y = 0;
      const gap = offset.length();
      if (gap > 0 && gap < 5.5) {
        separation.add(offset.normalize().multiplyScalar((5.5 - gap) / 5.5));
      }
    }

    const moveDirection = new THREE.Vector3();
    if (distance > 9.5) {
      moveDirection.copy(direction);
    } else if (distance < 6) {
      moveDirection.copy(direction).multiplyScalar(-1);
    } else {
      moveDirection.set(-direction.z, 0, direction.x)
        .multiplyScalar(enemy.userData.strafeSign);
    }

    if (separation.lengthSq() > 0) moveDirection.add(separation.multiplyScalar(1.4));
    if (moveDirection.lengthSq() > 0) moveDirection.normalize();

    const speed = enemy.userData.speed * (distance > 9.5 ? 1.25 : 0.85);
    let next = enemy.position.clone().add(moveDirection.multiplyScalar(speed * delta));

    if (circleHits(next.x, next.z, 0.7, enemy.position)) {
      const sideways = new THREE.Vector3(-direction.z, 0, direction.x)
        .multiplyScalar(enemy.userData.strafeSign);
      const sidewaysNext = enemy.position.clone().add(sideways.multiplyScalar(speed * 1.25 * delta));
      if (!circleHits(sidewaysNext.x, sidewaysNext.z, 0.7, enemy.position)) {
        next = sidewaysNext;
      } else {
        enemy.userData.strafeSign *= -1;
        const reverseNext = enemy.position.clone()
          .add(sideways.multiplyScalar(-speed * 1.25 * delta));
        if (!circleHits(reverseNext.x, reverseNext.z, 0.7, enemy.position)) next = reverseNext;
        else next = enemy.position.clone();
      }
    }

    enemy.position.copy(next);

    const playerLine = new THREE.Raycaster(
      new THREE.Vector3(enemy.position.x, 1.2, enemy.position.z),
      direction,
      0,
      distance
    );
    const blocked = playerLine.intersectObjects([...obstacles, ...sceneCollisionMeshes], false).length > 0;
    if (!blocked && distance < 22 && now >= enemy.userData.nextShotAt) {
      enemy.userData.nextShotAt = now + THREE.MathUtils.randInt(900, 1700);
      if (Math.random() < 0.72) damagePlayer(5 + Math.floor(Math.random() * 5), enemy);
      tone(70, 0.08, 0.025);
    }
  }
}

function damagePlayer(amount, enemy = null) {
  if (!playing) return;
  health -= amount;
  if (enemy) showDamageIndicator(enemy);
  if (health <= 0) endGame(false);
  updateHud();
  document.body.animate(
    [{ filter: "brightness(1)" }, { filter: "brightness(2) sepia(1) saturate(3)" }, { filter: "brightness(1)" }],
    { duration: 140 }
  );
}

function endGame(won) {
  playing = false;
  document.exitPointerLock?.();
  document.body.classList.remove("playing");
  const survived = survivalStartedAt ? Math.floor((performance.now() - survivalStartedAt) / 1000) : 0;
  const minutes = String(Math.floor(survived / 60)).padStart(2, "0");
  const seconds = String(survived % 60).padStart(2, "0");
  document.getElementById("end-eyebrow").textContent = "MISSION STATUS // ELIMINATED";
  document.getElementById("end-title").textContent = "陣亡";
  document.getElementById("end-score").textContent =
    `存活 ${minutes}:${seconds} // SCORE ${String(score).padStart(6, "0")}`;
  endScreen.classList.remove("hidden");
}

function resetGame() {
  for (const enemy of [...enemies]) scene.remove(enemy);
  enemies.length = 0;
  spawnEnemies();
  health = 100;
  ammo = 30;
  reserve = 90;
  score = 0;
  reloading = false;
  nextEnemyWaveAt = 0;
  clearRespawnAt = 0;
  survivalStartedAt = performance.now();
  spread = 0;
  previousMovement.set(0, 0, 0);
  currentWeapon = "rifle";
  smokeCount = 3;
  weapon.visible = true;
  killFeed.replaceChildren();
  camera.position.set(0, 1.7, 17);
  yaw = 0;
  pitch = 0;
  camera.rotation.set(0, 0, 0);
  updateHud();
  statusLabel.textContent = "OBJECTIVE ACTIVE";
  endScreen.classList.add("hidden");
}

function startGame() {
  resetGame();
  nextEnemyWaveAt = performance.now() + FIRST_ENEMY_WAVE_DELAY;
  startScreen.classList.add("hidden");
  endScreen.classList.add("hidden");
  playing = true;
  document.body.classList.add("playing");
  audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
  setTimeout(() => renderer.domElement.requestPointerLock(), 60);
}

const savedSensitivity = Number.parseInt(localStorage.getItem("ironRangeSensitivity") || "100", 10);
mouseSensitivity = THREE.MathUtils.clamp(savedSensitivity, 20, 300) / 100;
sensitivitySlider.value = String(Math.round(mouseSensitivity * 100));
sensitivityValue.textContent = `${Math.round(mouseSensitivity * 100)}%`;

sensitivitySlider.addEventListener("input", () => {
  const percent = Number.parseInt(sensitivitySlider.value, 10);
  mouseSensitivity = percent / 100;
  sensitivityValue.textContent = `${percent}%`;
  localStorage.setItem("ironRangeSensitivity", String(percent));
});

startButton.addEventListener("click", startGame);
restartButton.addEventListener("click", startGame);

document.addEventListener("pointerlockchange", () => {
  if (document.pointerLockElement !== renderer.domElement && playing) {
    statusLabel.textContent = "PAUSED // CLICK TO RESUME";
  } else if (document.pointerLockElement === renderer.domElement && playing) {
    statusLabel.textContent = `${enemies.length} HOSTILES`;
  }
});

renderer.domElement.addEventListener("click", () => {
  if (playing && document.pointerLockElement !== renderer.domElement) renderer.domElement.requestPointerLock();
});

document.addEventListener("mousemove", (event) => {
  if (document.pointerLockElement !== renderer.domElement) return;
  yaw -= event.movementX * 0.0022 * mouseSensitivity;
  pitch -= event.movementY * 0.0022 * mouseSensitivity;
  pitch = THREE.MathUtils.clamp(pitch, -1.45, 1.45);
  camera.rotation.set(pitch, yaw, 0, "YXZ");
});

document.addEventListener("mousedown", (event) => {
  if (event.button === 0) shoot();
});
document.addEventListener("keydown", (event) => {
  keys[event.code] = true;
  if (event.code === "KeyR") reload();
  if (event.code === "Digit1") setWeapon("rifle");
  if (event.code === "Digit3") setWeapon("knife");
  if (event.code === "KeyG") throwSmoke();
});
document.addEventListener("keyup", (event) => { keys[event.code] = false; });

window.addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.05);
  if (playing) {
    const now = performance.now();
    const elapsedSeconds = Math.floor((now - survivalStartedAt) / 1000);
    survivalLabel.textContent =
      `${String(Math.floor(elapsedSeconds / 60)).padStart(2, "0")}:${String(elapsedSeconds % 60).padStart(2, "0")}`;
    updateRadar();
    if (clearRespawnAt > 0) {
      const remainingSeconds = Math.ceil((clearRespawnAt - now) / 1000);
      if (remainingSeconds > 0) {
        statusLabel.textContent = `CLEAR // NEW WAVE ${remainingSeconds}`;
      } else {
        clearRespawnAt = 0;
        spawnReinforcements(ENEMIES_PER_WAVE);
        nextEnemyWaveAt = now + ENEMY_WAVE_INTERVAL;
      }
    } else if (now >= nextEnemyWaveAt) {
      spawnReinforcements(ENEMIES_PER_WAVE);
      nextEnemyWaveAt = now + ENEMY_WAVE_INTERVAL;
    }
    movePlayer(delta);
    updateEnemies(delta);
  }
  renderer.render(scene, camera);
}

updateHud();
animate();
