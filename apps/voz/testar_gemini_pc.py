"""
Teste de ponta a ponta do Gemini no PC SEM microfone: uma voz sintética (edge-tts) faz a pergunta no lugar da sua.
Prova o caminho todo: token pelo cérebro -> WebSocket do Google -> ferramenta no cérebro -> áudio de volta.
Saída em .jarvis/testes/gemini-pc.txt.   Rodar: python apps/voz/testar_gemini_pc.py
"""
import asyncio, io, json, queue, sys, tempfile, threading, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
try: sys.stdout.reconfigure(encoding="utf-8")   # console do Windows (cp1252) não imprime emoji
except Exception: pass
import requests, miniaudio, edge_tts
import gemini_pc

RAIZ = Path(__file__).resolve().parents[2]
SAIDA = RAIZ / ".jarvis" / "testes" / "gemini-pc.txt"
API = "http://127.0.0.1:7777"
PERGUNTAS = ["Quais são os próximos feriados?", "Jarvis, que horas são agora?"]

class AltoMudo:  # guarda o áudio em vez de tocar
    def __init__(self): self.bytes = 0; self.tocou = False
    def por(self, d): self.bytes += len(d); self.tocou = True
    def limpar(self): pass
    def vazio(self): return True
    def fechar(self): pass

def falar_em_pcm(texto):
    arq = Path(tempfile.gettempdir()) / "jarvis-teste-gemini.mp3"
    asyncio.run(edge_tts.Communicate(texto, "pt-BR-FranciscaNeural").save(str(arq)))
    som = miniaudio.decode_file(str(arq), output_format=miniaudio.SampleFormat.SIGNED16, nchannels=1, sample_rate=16000)
    return bytes(som.samples.tobytes()) + b"\x00" * 32000 * 1  # + 1 s de silêncio (fim da frase)

linhas = []
def log(s): print(s); linhas.append(str(s))
for p in PERGUNTAS:
    inicio = time.time()
    pcm = falar_em_pcm(p)
    fila = queue.Queue()
    for i in range(0, len(pcm), 3200): fila.put(pcm[i:i + 3200])
    class Mic:
        def stop(self): pass
    s = requests.post(f"{API}/live/sessao", json={"origem": "pc"}, timeout=10).json()
    if not s.get("ok"): log(f"[{p}] sessão recusada: {s.get('erro')}"); continue
    alto = AltoMudo(); gemini_pc._Alto = lambda: alto
    cancelar = threading.Event()
    ok = asyncio.run(gemini_pc._sessao(API, s, fila, Mic(), lambda: not fila.empty(), cancelar, log))
    log(f"[{p}] atendeu={ok} · áudio recebido={alto.bytes / 48000:.1f}s · {time.time() - inicio:.1f}s no total")
SAIDA.parent.mkdir(parents=True, exist_ok=True)
SAIDA.write_text("\n".join(linhas), encoding="utf-8")
