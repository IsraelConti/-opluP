# OCTO-FLOW AI — Orquestador Multi-Agente Local (Python + FastAPI + Playwright)

Sistema autónomo de orquestación en circuito cerrado dividido en tres niveles operativos, 100% local en disco sin depender de GitHub ni servicios externos de control de versiones:

1. **El Pulpo (Cabeza Pensante con Lápiz Luminoso):** Analiza peticiones del usuario, diseña el grafo DAG / Máquina de Estados y coordina los envíos a cada Globo.
2. **Las Medusas (Enjambre Programador):** Gestionan esperas (`delay`), dependencias estrictas, ejecución paralela, recolección de entregas de ChatGPT, recordatorios al Pulpo y bucles de corrección (`G4 -> G1`) con límite configurable de iteraciones.
3. **Los Globos (`G1`, `G2`, `G3`...) — Sesiones Reales e Independientes de ChatGPT:** Cada Globo usa su propio perfil persistente de navegador Chromium (`repositorio_archivos/sesiones_chatgpt/G1/`, `G2/`, etc.) gestionado con Playwright, permitiendo iniciar sesión una sola vez con correo, contraseña y código de verificación 2FA.

## Estructura del Proyecto

- `main.py` — Servidor FastAPI, endpoints REST y WebSockets en tiempo real.
- `octopus_brain.py` — Estratega central que interpreta órdenes directas (`@G1`, `Envía a G1: ...`) o diseña planes DAG complejos.
- `jellyfish_swarm.py` — Motor asíncrono (`asyncio`) de Medusas con Pausa, Reanudación, Detención y bucles.
- `chatgpt_bridge.py` — Gestor de sesiones persistentes de ChatGPT por Globo mediante Playwright (`launch_persistent_context`).
- `database.py` — Repositorio local autónomo en SQLite (`repositorio_local.db`) y carpetas en `/repositorio_archivos/`.
- `ai_client.py` — Conector híbrido para **API de OpenAI (`OPENAI_API_KEY`)** o **API Gemini (`GEMINI_API_KEY`)** con historiales independientes por Globo en SQLite (una sola clave compartida sirve para todos los Globos).
- `static/` — Interfaz web futurista (`index.html`, `style.css`, `app.js`).

## Opciones de Conexión para los Globos (`G1`, `G2`, `G3`...)

1. **Opción A — API de OpenAI / Gemini (Recomendada y más rápida):**
   Solo necesitas **una única clave** (`OPENAI_API_KEY` de `platform.openai.com/api-keys` o `GEMINI_API_KEY`). No hace falta crear una clave por cada Globo ni usar códigos 2FA: SQLite aísla el historial y el `system_prompt` de cada Globo automáticamente.
2. **Opción B — ChatGPT Web (Sesiones Playwright):**
   Navegadores Chromium independientes en `repositorio_archivos/sesiones_chatgpt/<ID>/` usando tu inicio de sesión oficial (con código de verificación por correo en el primer acceso).

## Instalación y Arranque en Local

```bash
python -m venv .venv
# En Linux/macOS:
source .venv/bin/activate
# En Windows:
# .venv\Scripts\activate

pip install -r requirements.txt
playwright install chromium

# Elige OpenAI API, Gemini API, o ambas:
export OPENAI_API_KEY="TU_CLAVE_DE_OPENAI"
export GEMINI_API_KEY="TU_CLAVE_DE_GEMINI"
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

Abre `http://localhost:8000` en tu navegador. Si eliges ChatGPT Web en local, haz clic sobre cualquier Globo (`G1`, `G2`...) para iniciar sesión en ChatGPT con tu correo y código de verificación: la sesión quedará guardada localmente en `repositorio_archivos/sesiones_chatgpt/`.
