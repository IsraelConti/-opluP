import asyncio
from pathlib import Path
from typing import Dict, Optional

from playwright.async_api import BrowserContext, Page, Playwright, async_playwright

from database import CHATGPT_SESSIONS_DIR, update_globe


class ChatGPTBridgeManager:
    """
    Gestor de sesiones persistentes e independientes de ChatGPT por cada Globo (G1, G2, G3...)
    mediante Playwright `launch_persistent_context` en disco local.
    """

    def __init__(self) -> None:
        self._playwright: Optional[Playwright] = None
        self._contexts: Dict[str, BrowserContext] = {}
        self._pages: Dict[str, Page] = {}
        self._locks: Dict[str, asyncio.Lock] = {}

    def _get_lock(self, globe_id: str) -> asyncio.Lock:
        if globe_id not in self._locks:
            self._locks[globe_id] = asyncio.Lock()
        return self._locks[globe_id]

    def _profile_dir(self, globe_id: str) -> Path:
        safe_id = "".join(c if c.isalnum() or c in ("-", "_") else "_" for c in globe_id)
        folder = CHATGPT_SESSIONS_DIR / safe_id
        folder.mkdir(parents=True, exist_ok=True)
        return folder

    async def _ensure_playwright(self) -> Playwright:
        if self._playwright is None:
            self._playwright = await async_playwright().start()
        return self._playwright

    async def _get_or_open_page(self, globe_id: str, headless: bool = False) -> Page:
        if globe_id in self._pages and not self._pages[globe_id].is_closed():
            return self._pages[globe_id]

        pw = await self._ensure_playwright()
        user_data_dir = str(self._profile_dir(globe_id))

        context = await pw.chromium.launch_persistent_context(
            user_data_dir=user_data_dir,
            headless=headless,
            viewport={"width": 1240, "height": 840},
            args=["--disable-blink-features=AutomationControlled"],
        )
        self._contexts[globe_id] = context
        page = context.pages[0] if context.pages else await context.new_page()
        self._pages[globe_id] = page

        if "chatgpt.com" not in page.url:
            await page.goto("https://chatgpt.com/", wait_until="domcontentloaded", timeout=45000)

        return page

    async def check_is_logged_in(self, page: Page) -> bool:
        try:
            composer = page.locator("#prompt-textarea, textarea[data-id='root'], div[contenteditable='true']#prompt-textarea")
            return await composer.first.is_visible(timeout=3500)
        except Exception:
            return False

    async def start_login_flow(self, globe_id: str, email: str, password: str) -> str:
        """
        Abre la ventana persistente de Chromium para el Globo, introduce correo y contraseña,
        y detecta si ChatGPT solicita código de verificación por correo (2FA) o entra directo.
        """
        async with self._get_lock(globe_id):
            page = await self._get_or_open_page(globe_id, headless=False)
            await page.bring_to_front()

            if await self.check_is_logged_in(page):
                update_globe(globe_id, {"session_status": "connected", "session_email": email})
                return "connected"

            # Pulsar botón de Iniciar sesión si estamos en la portada
            login_btn = page.locator("button:has-text('Log in'), button:has-text('Iniciar sesión')").first
            if await login_btn.is_visible(timeout=5000):
                await login_btn.click()

            # Introducir correo electrónico
            email_input = page.locator("input[type='email'], input[name='email'], input[id*='email']").first
            await email_input.wait_for(state="visible", timeout=20000)
            await email_input.fill(email)

            continue_btn = page.locator("button[type='submit'], button:has-text('Continue'), button:has-text('Continuar')").first
            await continue_btn.click()

            # Introducir contraseña
            pwd_input = page.locator("input[type='password'], input[name='password']").first
            await pwd_input.wait_for(state="visible", timeout=20000)
            await pwd_input.fill(password)

            submit_btn = page.locator("button[type='submit'], button:has-text('Continue'), button:has-text('Continuar')").first
            await submit_btn.click()

            await asyncio.sleep(3.0)

            if await self.check_is_logged_in(page):
                update_globe(globe_id, {"session_status": "connected", "session_email": email})
                return "connected"

            update_globe(globe_id, {"session_status": "awaiting_2fa", "session_email": email})
            return "awaiting_2fa"

    async def submit_verification_code(self, globe_id: str, code: str) -> str:
        """
        Introduce el código de verificación (2FA / correo) en el navegador abierto del Globo
        y deja la sesión persistente guardada en disco.
        """
        async with self._get_lock(globe_id):
            page = await self._get_or_open_page(globe_id, headless=False)
            await page.bring_to_front()

            code_input = page.locator("input[name='code'], input[inputmode='numeric'], input[type='text']").first
            await code_input.wait_for(state="visible", timeout=15000)
            await code_input.fill(code.strip())

            verify_btn = page.locator("button[type='submit'], button:has-text('Continue'), button:has-text('Continuar')").first
            if await verify_btn.is_visible(timeout=3000):
                await verify_btn.click()

            # Esperar a que aparezca el cuadro de chat de ChatGPT
            composer = page.locator("#prompt-textarea, div[contenteditable='true']#prompt-textarea").first
            await composer.wait_for(state="visible", timeout=45000)

            update_globe(globe_id, {"session_status": "connected"})
            return "connected"

    async def open_manual_browser(self, globe_id: str) -> None:
        """Abre o trae al frente la ventana de ChatGPT de este Globo para inspección manual."""
        async with self._get_lock(globe_id):
            page = await self._get_or_open_page(globe_id, headless=False)
            await page.bring_to_front()
            if await self.check_is_logged_in(page):
                update_globe(globe_id, {"session_status": "connected"})

    async def send_prompt_and_wait(self, globe_id: str, prompt: str, system_prompt: str = "") -> str:
        """
        Envía un mensaje a la sesión abierta de ChatGPT de este Globo, espera a que termine
        de escribir por completo y devuelve la respuesta recogida.
        """
        async with self._get_lock(globe_id):
            page = await self._get_or_open_page(globe_id, headless=False)

            if not await self.check_is_logged_in(page):
                raise RuntimeError(f"La sesión de ChatGPT del globo {globe_id} no está conectada. Inicia sesión primero.")

            full_prompt = f"[Rol del nodo: {system_prompt}]\n\n{prompt}" if system_prompt else prompt

            composer = page.locator("#prompt-textarea, div[contenteditable='true']#prompt-textarea").first
            await composer.wait_for(state="visible", timeout=20000)
            await composer.click()
            await composer.fill(full_prompt)
            await asyncio.sleep(0.4)

            prev_count = await page.locator("div[data-message-author-role='assistant']").count()
            send_btn = page.locator("button[data-testid='send-button'], button[aria-label*='Send'], button[aria-label*='Enviar']").first
            if await send_btn.is_visible(timeout=3000):
                await send_btn.click()
            else:
                await composer.press("Enter")

            # Esperar a que aparezca la nueva burbuja de respuesta del asistente
            for _ in range(90):
                await asyncio.sleep(0.5)
                cur_count = await page.locator("div[data-message-author-role='assistant']").count()
                if cur_count > prev_count:
                    break

            # Esperar hasta que el botón de detener generación desaparezca y el texto se estabilice
            last_text = ""
            stable_ticks = 0
            for _ in range(240):
                await asyncio.sleep(0.6)
                stop_btn = page.locator("button[data-testid='stop-button'], button[aria-label*='Stop']")
                is_generating = await stop_btn.count() > 0 and await stop_btn.first.is_visible()

                assistant_msgs = page.locator("div[data-message-author-role='assistant']")
                total = await assistant_msgs.count()
                current_text = ""
                if total > 0:
                    current_text = (await assistant_msgs.nth(total - 1).inner_text()).strip()

                if not is_generating and current_text and current_text == last_text:
                    stable_ticks += 1
                    if stable_ticks >= 2:
                        return current_text
                else:
                    stable_ticks = 0
                last_text = current_text

            return last_text or "Respuesta completada sin texto visible."

    async def close_globe_context(self, globe_id: str) -> None:
        async with self._get_lock(globe_id):
            ctx = self._contexts.pop(globe_id, None)
            self._pages.pop(globe_id, None)
            if ctx:
                await ctx.close()

    async def close_all(self) -> None:
        for gid in list(self._contexts.keys()):
            await self.close_globe_context(gid)
        if self._playwright:
            await self._playwright.stop()
            self._playwright = None


chatgpt_bridge = ChatGPTBridgeManager()
