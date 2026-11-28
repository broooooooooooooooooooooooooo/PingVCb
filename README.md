<p align="center">
  <img src="public/icons/logo-full.png" alt="PingVCb Logo" width="180" />
</p>

<h1 align="center">🏓 PingVCb — Cross-Play 3D Table Tennis</h1>

<p align="center">
  <strong>Juega al Ping Pong 3D en tiempo real entre Chrome / ChromeOS (<code>.swbn</code> IWA) y Meta Quest 3 / 3S / 2 / Pro (<code>.apk</code> WebXR)</strong>
</p>

---

## ✨ Características Principales

- **🌐 Multijugador Cross-Play P2P (WebRTC):** Crea una sala con un código de **4 caracteres** en tu Chromebook o Meta Quest y conecta al instante con baja latencia.
- **💻 Chrome / ChromeOS (`.swbn` Isolated Web App + Auto-Update):**
  - Empaquetado como **Signed Web Bundle (`.swbn`)** firmado con Ed25519.
  - Compatible con actualizaciones automáticas mediante **`update_manifest.json`** alojado en GitHub.
  - **Controles completos en Chromebook:** Ratón + Teclado (`WASD`/Flechas, `Espacio` Sacar/Smash, `Q/E` Efecto, `C` Cámara) **y Pantalla Táctil** (arrastra para mover la pala, desliza rápido para Smash + botones táctiles).
- **🥽 Meta Quest 3 / 3S / 2 / Pro (`.apk` WebXR):**
  - Realidad Virtual inmersiva 6DoF con los mandos Meta Touch.
  - **Feedback háptico** dinámico según la fuerza del golpeo.
  - Gatillo para sacar, botón **B/Y** para cambiar de mano dominante (diestro/zurdo) y Joystick para ajustar la posición respecto a la mesa.
  - Incluye servidor local embebido para jugar offline contra la IA y conexión directa a GitHub Pages para Cross-Play online.
- **🎨 Modelos 3D y Estadio Artesanales:**
  - Mesa profesional ITTF con bisel de aluminio, faldones `PINGVCB PRO`, estructura metálica plegable, ruedas giratorias, abrazaderas metálicas y red tejida con vibración física.
  - Palas ergonómicas de madera laminada de 5 capas con goma roja/negra micro-texturizada y mango acampanado con inserciones de carbono.
  - Pelota de competición 3 estrellas (`PINGVCB ★★★ 40+`) con rotación visible del efecto Magnus, estela luminosa y sombra de contacto.
  - Avatar 3D del rival (visor estilo Meta Quest VR o visor ChromeOS) y marcador **Jumbotron 3D en directo** sobre el estadio.

---

## 📦 Descargas (Releases)

Descarga la última versión desde [GitHub Releases](https://github.com/broooooooooooooooooooooooooo/PingVCb/releases):

| Plataforma | Archivo | Descripción |
| :--- | :--- | :--- |
| **Chrome / ChromeOS** | `pingvcb.swbn` | Isolated Web App firmada (IWA) |
| **Meta Quest 3 / 3S / 2 / Pro** | `pingvcb-quest.apk` | APK firmado para Meta Quest (WebXR + Offline IA) |
| **Auto-Update IWA** | `update_manifest.json` | Manifiesto de actualización automática para Chrome/ChromeOS |

---

## 💻 Instalación en Chrome / ChromeOS (`.swbn` + `update_manifest.json`)

- **Web Bundle ID:** `c4gsubacdlglemwrhahfiq4hgci2faeohokrrszsdjh7yvbyu4kqaaic`
- **URL del Update Manifest:**
  - GitHub Pages: `https://broooooooooooooooooooooooooo.github.io/PingVCb/update_manifest.json`
  - Raw GitHub: `https://raw.githubusercontent.com/broooooooooooooooooooooooooo/PingVCb/main/update_manifest.json`

### Opción 1: Instalación manual en Chrome / ChromeOS (Modo Desarrollador IWA)
1. Abre `chrome://flags` y activa:
   - `#enable-isolated-web-apps`
   - `#enable-isolated-web-app-dev-mode`
2. Reinicia Chrome / Chromebook.
3. Abre `chrome://web-app-internals/`.
4. En **Install IWA from Signed Web Bundle**, selecciona el archivo `pingvcb.swbn` descargado de Releases (o usa la URL del `update_manifest.json` en políticas de ChromeOS / `IsolatedWebAppInstallForceList`).

### Opción 2: Actualización automática por política ChromeOS (`IsolatedWebAppInstallForceList`)
```json
[
  {
    "web_bundle_id": "c4gsubacdlglemwrhahfiq4hgci2faeohokrrszsdjh7yvbyu4kqaaic",
    "update_manifest_url": "https://broooooooooooooooooooooooooo.github.io/PingVCb/update_manifest.json"
  }
]
```

---

## 🥽 Instalación en Meta Quest 3 / 3S / 2 / Pro (`.apk`)

1. Descarga `pingvcb-quest.apk` desde [Releases](https://github.com/broooooooooooooooooooooooooo/PingVCb/releases).
2. Instálalo en tus gafas usando **SideQuest**, **Meta Quest Developer Hub** o por **ADB**:
   ```bash
   adb install -r pingvcb-quest.apk
   ```
3. Abre **PingVCb VR** desde *Orígenes desconocidos* en tu biblioteca de Meta Quest.
4. Pulsa **"Entrar en Realidad Virtual"** para jugar en 6DoF con mandos Touch y háptica.

---

## 🎮 Cómo Jugar Multijugador Cross-Play (Chromebook ↔ Meta Quest)

1. **Jugador 1** (Chromebook o Quest): pulsa **Crear Sala Cross-Play** → aparecerá un código de 4 caracteres (ej. `K7P2`).
2. **Jugador 2** (en la otra plataforma): pulsa **Unirse a Sala**, introduce el código con el teclado grande táctil/VR y pulsa **Conectar y Jugar**.
3. ¡Listo! Ambos jugaréis en la misma mesa 3D con sincronización en tiempo real.

---

## 🛠️ Compilar desde el Código Fuente

```bash
npm install
npm run build:swbn   # Genera release/pingvcb.swbn y update_manifest.json
npm run build:apk    # Genera release/pingvcb-quest.apk (requiere Android SDK)
```
