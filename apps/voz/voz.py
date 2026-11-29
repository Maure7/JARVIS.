"""
VOZ DO JARVIS NO PC
Segure Alt + Shift e fale. Com o Gemini ligado (ia.gemini.noPc), a conversa é com o Gemini Live (gemini_pc.py).
Sem ele: ao soltar, Whisper transcreve -> cérebro responde -> edge-tts (ou Piper, sem internet) fala.

Rodar:  python apps/voz/voz.py
No caminho antigo tudo roda neste PC; com o Gemini, o áudio vai direto para o Google (token temporário, sem a chave).
"""
import asyncio, json, os, re, sys, tempfile, threading, time, wave
from pathlib import Path

# Privacidade: sem telemetria do Hugging Face (de onde o modelo do Whisper é baixado uma única vez)
os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
os.environ.setdefault("HF_HUB_DISABLE_IMPLICIT_TOKEN", "1")

import numpy as np
import requests
import sounddevice as sd
import keyboard
from faster_whisper import WhisperModel

RAIZ = Path(__file__).resolve().parents[2]
ARQ_CONFIG = RAIZ / "config" / "jarvis.config.json"
_config_boa = {}
def ler_config():  # lido a cada fala: a persona pode ter mudado
    global _config_boa
    try:
        _config_boa = json.loads(ARQ_CONFIG.read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:  # arquivo sendo editado ou com erro: segue com a última versão boa
        if not _config_boa: raise
        print("⚠️  config com erro, usando a última versão boa:", e)
    return _config_boa
CONFIG = ler_config()
API = f"http://127.0.0.1:{os.environ.get('JARVIS_PORT', '7777')}"
TAXA = 16_000
# Modelo do Whisper: config "voz.whisper" (ou variável JARVIS_WHISPER). small = rápido; medium = mais preciso
MODELO_WHISPER = os.environ.get("JARVIS_WHISPER") or CONFIG.get("voz", {}).get("whisper", "small")
PASTA_VOZES = Path(__file__).parent / "vozes"

# Ctrl = cancelar: durante a gravação/transcrição (não envia nada à IA) e durante a fala (interrompe).
cancelar = threading.Event()
# Hora do último Ctrl. Um Ctrl antigo (ex.: Ctrl+C/Ctrl+V em outro programa) não pode cancelar
# um pedido novo do celular: só vale o Ctrl apertado DEPOIS que o pedido começou.
ultimo_ctrl = [0.0]
def _ao_ctrl(_):
    ultimo_ctrl[0] = time.time(); cancelar.set()

def tocar(audio, taxa, interrompivel=True):
    """Toca o áudio; se interrompível, para na hora quando o Ctrl é pressionado."""
    sd.play(audio, taxa)
    while sd.get_stream().active:
        if interrompivel and cancelar.is_set():
            sd.stop(); print("⏹️  Fala interrompida."); return
        time.sleep(0.03)

# BIPES: no Windows tocam pelo próprio sistema (winsound), separados do microfone e da voz.
# Antes usavam o mesmo canal de áudio da gravação, e às vezes "sumiam".
_PASTA_BIPES = Path(tempfile.gettempdir()) / "jarvis-bipes"
def _gerar_bipe(nome, notas):
    _PASTA_BIPES.mkdir(exist_ok=True)
    arq = _PASTA_BIPES / f"{nome}.wav"
    taxa = 44_100
    partes = []
    for freq, ms in notas:
        t = np.linspace(0, ms / 1000, int(taxa * ms / 1000), False)
        env = np.minimum(1, np.minimum(t * 200, (t[-1] - t + 1e-4) * 60))  # ataque e fim suaves
        partes.append((0.3 * np.sin(2 * np.pi * freq * t) * env * 32767).astype(np.int16))
        partes.append(np.zeros(int(taxa * 0.04), dtype=np.int16))
    with wave.open(str(arq), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(taxa); w.writeframes(np.concatenate(partes).tobytes())
    return arq

BIPES = {}
def preparar_bipes():
    BIPES.update({
        "inicio": _gerar_bipe("inicio", [(880, 110)]),
        "fim": _gerar_bipe("fim", [(520, 110)]),
        "cancelado": _gerar_bipe("cancelado", [(330, 90), (250, 120)]),
        "feito": _gerar_bipe("feito", [(990, 70), (1320, 90)]),   # comando da casa executado
    })

def bip(nome="inicio"):
    arq = BIPES.get(nome)
    if sys.platform == "win32" and arq:
        import winsound
        winsound.PlaySound(str(arq), winsound.SND_FILENAME | winsound.SND_ASYNC | winsound.SND_NODEFAULT)
    elif arq:
        with wave.open(str(arq)) as w:
            sd.play(np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16), w.getframerate())

def achar_voz() -> Path | None:
    nome = CONFIG.get("voz", {}).get("vozReserva") or CONFIG.get("voz", {}).get("voz", "pt_BR-cadu")
    candidatos = sorted(PASTA_VOZES.glob(f"{nome}*.onnx"), reverse=True)  # high > medium > low
    return candidatos[0] if candidatos else None

_voz_carregada = None

def carregar_voz():
    global _voz_carregada
    if _voz_carregada is None:
        caminho = achar_voz()
        if caminho:
            try:
                from piper import PiperVoice
                _voz_carregada = PiperVoice.load(str(caminho))
            except Exception as e:
                print("⚠️  Piper indisponível:", e)
    return _voz_carregada

def limpar(texto: str) -> str:
    """Tira markdown, emojis e símbolos que o Piper leria em voz alta."""
    texto = re.sub(r"[*_#`>|~\[\]]", " ", texto)
    texto = re.sub(r"[^\w\s.,;:!?()%$'\"\-–—/ºª°]", " ", texto)  # \w cobre letras acentuadas
    return re.sub(r"\s+", " ", texto).strip()

def voz_da_persona() -> str | None:
    cfg = ler_config()
    return cfg.get("personas", {}).get(cfg.get("assistenteAtivo", "jarvis"), {}).get("voz")

def velocidade_voz() -> str:
    """Velocidade da fala (config voz.velocidade), ex.: "+15%". Valor estranho volta ao padrão."""
    v = str(ler_config().get("voz", {}).get("velocidade", "+15%"))
    return v if re.fullmatch(r"[+-]\d{1,2}%", v) else "+15%"

# Palavras que as vozes neurais leem em inglês/italiano: escrevemos do jeito que se fala em português
_PRONUNCIA = [(r"\bLEDs?\b", "léd"), (r"\bok\b", "okei"), (r"\bWi-?Fi\b", "uai-fai"), (r"\bPC\b", "pecê"),
              (r"\bMoodle\b", "Múdol"), (r"\bInter\b", "Ínter")]
# Obs.: grafia "abrasileirada" não tira sotaque de uma voz estrangeira (o sotaque está no timbre),
# por isso só corrigimos palavras que seriam lidas em outro idioma.
def adaptar_para_voz(texto: str, voz: str | None = None) -> str:
    for padrao, troca in _PRONUNCIA:
        texto = re.sub(padrao, troca, texto, flags=re.I)
    return texto

def falar_edge(texto: str, voz: str, interrompivel=True) -> bool:
    """Voz neural da Microsoft (edge-tts). Precisa de internet. Devolve False se falhar."""
    try:
        import edge_tts, miniaudio
    except ImportError:
        print("⚠️  edge-tts/miniaudio não instalados (python -m pip install -r apps/voz/requirements.txt)")
        return False
    with tempfile.NamedTemporaryFile(suffix=".mp3", delete=False) as f:
        mp3 = f.name
    try:
        asyncio.run(asyncio.wait_for(edge_tts.Communicate(adaptar_para_voz(texto, voz), voz, rate=velocidade_voz()).save(mp3), timeout=15))
        dec = miniaudio.decode_file(mp3, output_format=miniaudio.SampleFormat.SIGNED16, nchannels=1, sample_rate=24_000)
        tocar(np.frombuffer(dec.samples, dtype=np.int16), dec.sample_rate, interrompivel)
        return True
    except Exception as e:
        print(f"⚠️  Voz online indisponível ({type(e).__name__}); usando a reserva.")
        return False
    finally:
        try: os.remove(mp3)
        except OSError: pass

def falar_piper(texto: str, interrompivel=True):
    voz = carregar_voz()
    if not voz:
        print("⚠️  Voz reserva não encontrada em apps/voz/vozes/ (veja o README).")
        return
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as f:
        saida = f.name
    try:
        with wave.open(saida, "wb") as w:
            if hasattr(voz, "synthesize_wav"): voz.synthesize_wav(texto, w)
            else: voz.synthesize(texto, w)
        with wave.open(saida, "rb") as w:
            audio = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16)
            tocar(audio, w.getframerate(), interrompivel)
    except Exception as e:
        print("⚠️  Erro ao falar:", e)
    finally:
        try: os.remove(saida)
        except OSError: pass

_trava_fala = threading.Lock()
def falar(texto: str, interrompivel=True):
    texto = limpar(texto)
    if not texto:
        return
    with _trava_fala:  # uma fala por vez (PC e celular podem pedir juntos)
        voz = voz_da_persona()
        if voz and falar_edge(texto, voz, interrompivel):
            return
        falar_piper(texto, interrompivel)

def gemini_no_pc() -> bool:
    """ia.gemini.ligado e ia.gemini.noPc (padrão: sim) no config: Alt + Shift conversa com o Gemini."""
    g = (ler_config().get("ia") or {}).get("gemini") or {}
    return bool(g.get("ligado")) and g.get("noPc", True) is not False

def atalho_pressionado() -> bool:
    return keyboard.is_pressed("alt") and keyboard.is_pressed("shift")

def gravar() -> np.ndarray:
    blocos = []
    with sd.InputStream(samplerate=TAXA, channels=1, dtype="float32",
                        callback=lambda d, *_: blocos.append(d.copy())):
        while atalho_pressionado() and not cancelar.is_set():
            time.sleep(0.03)
    return np.concatenate(blocos).flatten() if blocos else np.zeros(0, dtype=np.float32)

def perguntar(texto: str, origem: str = "voz-pc") -> dict:
    """Envia ao cérebro. Se o Ctrl for pressionado enquanto ele pensa, cancela (a resposta nem vem)."""
    resultado = {}
    def enviar():
        try: resultado["r"] = requests.post(f"{API}/comando", json={"texto": texto, "origem": origem}, timeout=240).json()
        except requests.RequestException as e: resultado["erro"] = e
    t = threading.Thread(target=enviar, daemon=True); t.start()
    comeco = time.time()
    while t.is_alive():
        if cancelar.is_set() and ultimo_ctrl[0] >= comeco:
            try: requests.post(f"{API}/cancelar", json={}, timeout=5)
            except requests.RequestException: pass
            bip("cancelado"); print("❌ Raciocínio cancelado.")
            return {"cancelado": True}   # não espera o cérebro: volta a ouvir na hora
        time.sleep(0.05)
    if "erro" in resultado: raise resultado["erro"]
    return resultado.get("r", {})

WHISPER = None
_trava_whisper = threading.Lock()
# Vocabulário CURTO: cada palavra aqui é processada em toda transcrição (prompt longo = mais lento)
VOCABULARIO_TOTAL = ""
# "Moodle" saiu daqui: puxava "mude" para "Moodle" ("Moodle acord para vermelho")
VOCABULARIO = "Jarvis, Mega Brain, LED, luz, mude a cor, FOUX, Cyber, Neon, Realeza, Lima."

def transcrever(audio: np.ndarray) -> str:
    # Pedidos curtos (< 4 s): busca mais leve (beam 1) — bem mais rápido e quase igual em precisão
    feixe = 1 if len(audio) < TAXA * 4 else 3
    with _trava_whisper:  # PC e celular podem chegar juntos: um de cada vez
        inicio = time.time()
        segs, _ = WHISPER.transcribe(audio, language="pt", vad_filter=True, beam_size=feixe, without_timestamps=True,
                                     condition_on_previous_text=False, initial_prompt=VOCABULARIO_TOTAL)
        segs = list(segs)
        print(f"⏱️  Whisper: {time.time() - inicio:.1f}s para {len(audio) / TAXA:.1f}s de áudio")
        return " ".join(s.text.strip() for s in segs).strip()

# ================= CELULAR COMO MICROFONE (Fase 3) =================
# O app do A15 detecta "Jarvis"/"Mega Brain", grava o pedido e manda o áudio para cá (porta 7779).
# Só aceita aparelhos da rede de casa com o token do .env.
PORTA_CELULAR = 7779
FALA_NO_CELULAR = re.compile(r"[,\s]*\b(fal[ae]|responde|responda|diga|diz)\b.{0,12}\b(pelo|no) (celular|telefone)\b[.!]?", re.I)

FALA_NO_PC = re.compile(r"[,\s]*\b(fal[ae]|responde|responda|diga|diz)\b.{0,12}\b(pelo|no) (pc|computador)\b[.!]?", re.I)
def onde_responder_celular(texto: str) -> bool:
    """True = a resposta sai pelo celular (TTS do Android)."""
    if FALA_NO_CELULAR.search(texto): return True
    if FALA_NO_PC.search(texto): return False
    return ler_config().get("voz", {}).get("respostaCelular", "celular") != "pc"
def velocidade_numero() -> float:
    """"+15%" -> 1.15 (o TTS do Android usa número)."""
    return round(1 + int(velocidade_voz().rstrip("%")) / 100, 2)

def ler_env(chave: str) -> str:
    env = RAIZ / ".env"
    if env.exists():
        for linha in env.read_text(encoding="utf-8").splitlines():
            if linha.startswith(chave + "="): return linha.split("=", 1)[1].strip()
    return ""

def ler_token() -> str:
    return ler_env("JARVIS_TOKEN")

def iniciar_servidor_celular():
    import hmac
    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
    token = ler_token()
    if len(token) < 32:
        print("⚠️  Sem JARVIS_TOKEN forte no .env: o celular não poderá mandar voz para o PC.")
        return
    privado = re.compile(r"^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.)")

    class Atendente(BaseHTTPRequestHandler):
        def log_message(self, *a): pass
        def _json(self, codigo, obj):
            corpo = json.dumps(obj, ensure_ascii=False).encode("utf-8")
            self.send_response(codigo); self.send_header("content-type", "application/json; charset=utf-8")
            self.send_header("content-length", str(len(corpo))); self.end_headers(); self.wfile.write(corpo)
        def do_GET(self):
            if self.path == "/ping": return self._json(200, {"ok": True})
            self._json(404, {})
        def do_POST(self):
            if not privado.match(self.client_address[0]): return self._json(403, {"erro": "fora da rede de casa"})
            if not hmac.compare_digest(self.headers.get("Authorization", ""), f"Bearer {token}"): return self._json(401, {"erro": "token"})
            try: tamanho = int(self.headers.get("content-length", "0"))
            except ValueError: tamanho = 0
            if self.path == "/texto":
                # O celular já transcreveu com o reconhecimento OFFLINE do Android: chega só o texto (bem mais rápido)
                if not 2 <= tamanho <= 4000: return self._json(400, {"erro": "texto inválido"})
                try: texto = str(json.loads(self.rfile.read(tamanho).decode("utf-8")).get("texto", ""))[:1000].strip()
                except (ValueError, AttributeError): return self._json(400, {"erro": "JSON inválido"})
                print(f"📱 Celular (texto): {texto}")
                return self._atender(texto)
            if self.path != "/transcrever": return self._json(404, {})
            if not 3200 <= tamanho <= 16_000 * 2 * 20: return self._json(400, {"erro": "áudio inválido"})  # 0,1 s a 20 s
            bruto = self.rfile.read(tamanho)
            bruto = bruto[: len(bruto) // 2 * 2]  # número ímpar de bytes não derruba o servidor
            pcm = np.frombuffer(bruto, dtype=np.int16).astype(np.float32) / 32768
            texto = transcrever(pcm)
            print(f"📱 Celular: {texto}")
            return self._atender(texto)
        def _atender(self, texto):
            if not texto: return self._json(200, {"texto": "", "resposta": "", "naoEntendi": True})
            # Padrão (voz.respostaCelular): quem pergunta pelo celular ouve a resposta NO celular.
            # "…fala pelo celular" / "…fala no PC" decide só para aquele pedido.
            no_celular = onde_responder_celular(texto)
            pedido = FALA_NO_PC.sub("", FALA_NO_CELULAR.sub("", texto)).strip() or texto
            cfg = ler_config()
            extra = {"persona": cfg.get("assistenteAtivo", "jarvis"), "velocidade": velocidade_numero()}
            try:
                # "voz-celular" = a resposta sai pela voz do Android (o cérebro tira as gírias gaúchas)
                resp = perguntar(pedido, origem="voz-celular" if no_celular else "voz-celular-pc")
            except requests.RequestException:
                return self._json(200, {"texto": texto, "resposta": "O cérebro está desligado.", "falarNoCelular": True, **extra})
            if resp.get("cancelado"): return self._json(200, {"texto": texto, "cancelado": True})
            resposta = resp.get("falar") if resp.get("composto") else (resp.get("texto") or "")
            silencioso = bool(resp.get("silencioso"))
            print(f"🤖 {resp.get('modelo', 'local')}: {resp.get('texto', '')}")
            extra["persona"] = ler_config().get("assistenteAtivo", "jarvis")  # pode ter trocado neste pedido
            # "continuar": o Jarvis fez uma pergunta ("O que devo anotar?") e o celular já volta a ouvir, sem o nome
            self._json(200, {"texto": texto, "resposta": limpar(resposta), "silencioso": silencioso, "falarNoCelular": no_celular,
                             "continuar": bool(resp.get("continuar")), **extra})
            if not silencioso and not no_celular and resposta:
                threading.Thread(target=falar, args=(resposta, False), daemon=True).start()

    servidor = ThreadingHTTPServer(("0.0.0.0", PORTA_CELULAR), Atendente)
    threading.Thread(target=servidor.serve_forever, daemon=True).start()
    print(f"📱 Pronto para receber voz do celular na porta {PORTA_CELULAR}.")

_trava = None
def garantir_instancia_unica():
    """Só um programa de voz por vez: ocupa uma porta local como 'cadeado'."""
    global _trava
    import socket
    _trava = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        _trava.bind(("127.0.0.1", 47_777))
    except OSError:
        print("⚠️  Já existe um programa de voz do Jarvis rodando. Feche o outro terminal (Ctrl+C) e tente de novo.")
        sys.exit(1)

def main():
    garantir_instancia_unica()
    preparar_bipes()
    print(f"⏳ Carregando Whisper '{MODELO_WHISPER}' (a primeira vez baixa o modelo)...")
    global WHISPER
    # Depois da primeira vez, carrega só do disco (sem consultar a internet)
    try:
        WHISPER = WhisperModel(MODELO_WHISPER, device="cpu", compute_type="int8", cpu_threads=4, num_workers=1, local_files_only=True)
    except Exception:
        print("⬇️  Baixando o modelo do Whisper (só na primeira vez)...")
        WHISPER = WhisperModel(MODELO_WHISPER, device="cpu", compute_type="int8", cpu_threads=4, num_workers=1)
    whisper = WHISPER
    global VOCABULARIO_TOTAL  # palavras extras (ex.: a senha de voz) ficam no .env, nunca no código
    extra = ler_env("JARVIS_VOCAB_EXTRA")
    VOCABULARIO_TOTAL = f"{VOCABULARIO[:-1]}, {extra}." if extra else VOCABULARIO
    reserva = achar_voz()   # a voz reserva (Piper) só é carregada se precisar (economiza RAM)
    cfg = ler_config()
    vozes = {p.get("nome", k): p.get("voz", "—") for k, p in cfg.get("personas", {}).items()}
    print(f"🔊 Vozes: {vozes}  ·  reserva offline: {reserva.name if reserva else 'NÃO ENCONTRADA'}")

    iniciar_servidor_celular()
    keyboard.on_press_key("ctrl", _ao_ctrl)
    print("🎙️  Pronto. Segure Alt + Shift e fale.  Ctrl cancela a pergunta (ou interrompe a fala).  Ctrl+C sai.")

    while True:
        if not atalho_pressionado():
            time.sleep(0.03); continue
        cancelar.clear()
        bip("inicio")
        if gemini_no_pc():
            # Gemini Live (mesma voz e ferramentas do celular). Se não der, o que já foi falado segue pelo caminho antigo.
            try:
                import gemini_pc
                atendeu, audio_antes = gemini_pc.conversar(API, atalho_pressionado, cancelar, log=print)
            except Exception as e:
                print(f"⚠️  Gemini: {e}"); atendeu, audio_antes = False, np.zeros(0, dtype=np.float32)
            if atendeu or cancelar.is_set():
                continue
            audio = np.concatenate([audio_antes, gravar()]) if atalho_pressionado() else audio_antes
        else:
            audio = gravar()
        if cancelar.is_set():
            bip("cancelado")
            print("❌ Cancelado (nada foi enviado)."); continue
        bip("fim")
        if len(audio) < TAXA * 0.4:  # menos de 0,4 s: toque acidental
            continue
        inicio = time.time()
        texto = transcrever(audio)
        if cancelar.is_set():  # Ctrl durante a transcrição: ainda dá tempo de não gastar token
            bip("cancelado"); print("❌ Cancelado antes de enviar."); continue
        if not texto:
            print("🤷 Não entendi nada."); continue
        print(f"🗣️  Você ({time.time() - inicio:.1f}s): {texto}")
        try:
            resp = perguntar(texto)
        except requests.RequestException:
            if not cancelar.is_set(): falar("O cérebro está desligado, senhor.")
            continue
        if resp.get("cancelado"):
            continue
        resposta = resp.get("falar") if resp.get("composto") else (resp.get("texto") or resp.get("erro") or "")
        print(f"🤖 {resp.get('modelo', 'local')}: {resp.get('texto', '')}")
        if resp.get("silencioso"):   # comandos da casa: só executa, com um bip de confirmação
            bip("feito"); continue
        if resp.get("confirmacao"):
            resposta += " Confirme no painel."
        cancelar.clear()  # o Ctrl agora passa a valer para interromper a fala
        falar(resposta)

if __name__ == "__main__":
    try: main()
    except KeyboardInterrupt: print("\nAté logo, senhor.")
