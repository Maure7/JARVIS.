"""
GEMINI LIVE NO PC: segure Alt + Shift e fale. Quem responde é o Gemini, na voz da persona (Charon ou Puck), com as
mesmas ferramentas do celular (luz, Moodle, notas do Obsidian, Spotify, clima, notícias...). O qwen fica só de reserva.

Como funciona (igual ao celular):
  1) o microfone começa a gravar NA HORA (nada do começo da frase se perde enquanto conecta)
  2) o cérebro (/live/sessao) pede ao Google um token temporário de 1 uso; a chave do .env nunca sai do cérebro
  3) WebSocket direto com o Google: áudio 16 kHz vai, áudio 24 kHz volta e toca aqui
  4) ferramentas: o Gemini pede, o cérebro executa (/live/ferramenta) e a resposta volta para ele
Sem Gemini (sem internet, cota, Protocolo Zero): devolve o áudio já gravado e o voz.py segue pelo caminho antigo.
"""
import asyncio, base64, json, queue, threading, time
from urllib.parse import quote

import numpy as np
import requests
import sounddevice as sd

URL_WS = ("wss://generativelanguage.googleapis.com/ws/"
          "google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=")
TAXA_MIC, TAXA_VOZ, BLOCO = 16_000, 24_000, 1_600   # 100 ms por bloco
MAX_SESSAO = 120  # s


class _Alto:
    """Toca o áudio que chega do Gemini (PCM 16 bits, 24 kHz) sem travar quem recebe."""
    def __init__(self):
        self.buf = bytearray(); self.trava = threading.Lock(); self.tocou = False
        self.saida = sd.RawOutputStream(samplerate=TAXA_VOZ, channels=1, dtype="int16", callback=self._cb, blocksize=1200)
        self.saida.start()
    def _cb(self, out, frames, _t, _s):
        n = frames * 2
        with self.trava:
            pedaco = bytes(self.buf[:n]); del self.buf[:n]
        out[:len(pedaco)] = pedaco
        if len(pedaco) < n: out[len(pedaco):] = b"\x00" * (n - len(pedaco))
    def por(self, dados: bytes):
        with self.trava: self.buf.extend(dados)
        self.tocou = True
    def limpar(self):
        with self.trava: self.buf.clear()
    def vazio(self) -> bool:
        with self.trava: return not self.buf
    def fechar(self):
        try: self.saida.stop(); self.saida.close()
        except Exception: pass


def conversar(api: str, segurando, cancelar, log=print):
    """Uma conversa por Alt + Shift. Retorna (atendeu, audio_float32_gravado)."""
    fila: "queue.Queue[bytes]" = queue.Queue()
    gravado: list = []
    def ao_gravar(dados, *_):
        b = bytes(dados); fila.put(b); gravado.append(b)
    mic = sd.RawInputStream(samplerate=TAXA_MIC, channels=1, dtype="int16", blocksize=BLOCO, callback=ao_gravar)
    mic.start()
    def audio_gravado():
        bruto = b"".join(gravado)
        return np.frombuffer(bruto, dtype=np.int16).astype(np.float32) / 32768.0 if bruto else np.zeros(0, dtype=np.float32)
    try:
        try:
            s = requests.post(f"{api}/live/sessao", json={"origem": "pc"}, timeout=8).json()
        except requests.RequestException as e:
            log(f"⚠️  Gemini: cérebro não respondeu ({e.__class__.__name__})"); return False, audio_gravado()
        if not s.get("ok"):
            log(f"⚠️  Gemini indisponível: {s.get('erro', 'sem motivo')}"); return False, audio_gravado()
        try:
            atendeu = asyncio.run(_sessao(api, s, fila, mic, segurando, cancelar, log))
        except Exception as e:
            log(f"⚠️  Gemini caiu: {e}")
            _registrar(api, erro=f"pc: {e}")
            atendeu = False
        return atendeu, (np.zeros(0, dtype=np.float32) if atendeu else audio_gravado())
    finally:
        try: mic.stop(); mic.close()
        except Exception: pass


def _registrar(api, **dados):
    try: requests.post(f"{api}/live/registro", json=dados, timeout=3)
    except requests.RequestException: pass


async def _sessao(api, s, fila, mic, segurando, cancelar, log) -> bool:
    import aiohttp  # vem junto com o edge-tts
    alto = _Alto()
    voce, ele = [], []
    estado = {"pronto": False, "fim_fala": False, "turno": False, "ferramentas": 0, "erro": None}
    loop = asyncio.get_running_loop()
    inicio = time.time()
    try:
        async with aiohttp.ClientSession() as http:
            async with http.ws_connect(URL_WS + quote(s["token"], safe=""), heartbeat=20, max_msg_size=0) as ws:
                await ws.send_str(json.dumps({"setup": s["setup"]}))

                async def enviar_microfone():
                    # espera o "setupComplete"; o que foi falado antes está guardado na fila e sai em seguida
                    while not estado["pronto"] and not estado["erro"]:
                        if time.time() - inicio > 8: estado["erro"] = "o Google não respondeu"; return
                        await asyncio.sleep(0.02)
                    while (segurando() and not cancelar.is_set()) or not fila.empty():
                        try: b = fila.get_nowait()
                        except queue.Empty: await asyncio.sleep(0.02); continue
                        await ws.send_str(json.dumps({"realtimeInput": {"audio": {
                            "data": base64.b64encode(b).decode(), "mimeType": f"audio/pcm;rate={TAXA_MIC}"}}}))
                        if not segurando(): break
                    try: mic.stop()
                    except Exception: pass
                    estado["fim_fala"] = True
                    await ws.send_str(json.dumps({"realtimeInput": {"audioStreamEnd": True}}))

                async def ferramenta(ch):
                    def chamar():
                        try:
                            r = requests.post(f"{api}/live/ferramenta", json={"nome": ch.get("name"), "args": ch.get("args") or {}}, timeout=25)
                            return r.json().get("resultado") or {"erro": f"falhou ({r.status_code})"}
                        except requests.RequestException: return {"erro": "o cérebro não respondeu"}
                    log(f"🛠️  Gemini: {ch.get('name')}")
                    return {"id": ch.get("id"), "name": ch.get("name"), "response": await loop.run_in_executor(None, chamar)}

                envio = asyncio.create_task(enviar_microfone())
                while True:
                    try: msg = await ws.receive(timeout=25)   # 25 s sem nada do Google: encerra
                    except asyncio.TimeoutError: estado["erro"] = estado["erro"] or "o Google ficou em silêncio"; break
                    if cancelar.is_set(): alto.limpar(); break
                    if time.time() - inicio > MAX_SESSAO: break
                    if msg.type not in (aiohttp.WSMsgType.TEXT, aiohttp.WSMsgType.BINARY): break
                    m = json.loads(msg.data if msg.type == aiohttp.WSMsgType.TEXT else msg.data.decode("utf-8"))
                    if "setupComplete" in m: estado["pronto"] = True; continue
                    if "error" in m: estado["erro"] = str(m["error"].get("message", m["error"]))[:120]; break
                    c = m.get("serverContent")
                    if c:
                        if (t := (c.get("inputTranscription") or {}).get("text")): voce.append(t)
                        if (t := (c.get("outputTranscription") or {}).get("text")): ele.append(t)
                        if c.get("interrupted"): alto.limpar()
                        for p in ((c.get("modelTurn") or {}).get("parts") or []):
                            d = (p.get("inlineData") or {}).get("data")
                            if d: alto.por(base64.b64decode(d))
                        if c.get("turnComplete") and estado["fim_fala"] and not estado["ferramentas"]: estado["turno"] = True; break
                    if "toolCall" in m:
                        estado["ferramentas"] += 1
                        respostas = [await ferramenta(ch) for ch in m["toolCall"].get("functionCalls", [])]
                        await ws.send_str(json.dumps({"toolResponse": {"functionResponses": respostas}}))
                        estado["ferramentas"] -= 1
                    if "goAway" in m: break
                envio.cancel()
                # deixa terminar de falar (Ctrl interrompe)
                while not alto.vazio() and not cancelar.is_set() and time.time() - inicio < MAX_SESSAO:
                    await asyncio.sleep(0.05)
                await asyncio.sleep(0.25)
    finally:
        alto.fechar()
    if estado["erro"] and not alto.tocou:
        log(f"⚠️  Gemini: {estado['erro']}"); _registrar(api, erro=f"pc: {estado['erro']}"); return False
    if voce or ele:
        log(f"🗣️  Você: {''.join(voce).strip()}\n🤖 Gemini: {''.join(ele).strip()}")
        _registrar(api, voce="".join(voce).strip(), resposta="".join(ele).strip())
    return alto.tocou or bool(ele)
