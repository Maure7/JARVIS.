# Teste do voz.py sem microfone: stubs para sounddevice, keyboard e faster_whisper.
import sys, types, time, threading, importlib.util
for nome in ["sounddevice", "keyboard", "faster_whisper"]:
    m = types.ModuleType(nome); sys.modules[nome] = m
sys.modules["faster_whisper"].WhisperModel = object
spec = importlib.util.spec_from_file_location("voz", sys.argv[1] if len(sys.argv) > 1 else str(__import__("pathlib").Path(__file__).with_name("voz.py"))); voz = importlib.util.module_from_spec(spec); spec.loader.exec_module(voz)

class Resp:
    def __init__(s, d): s.d = d
    def json(s): return s.d
posts = []
def post_lento(url, json=None, timeout=None):
    posts.append(url)
    if url.endswith("/comando"): time.sleep(0.4); return Resp({"texto": "ok"})
    return Resp({})
voz.requests.post = post_lento

# 1) Ctrl antigo (Ctrl+C em outro programa) NÃO cancela um pedido novo do celular
voz._ao_ctrl(None); time.sleep(0.05)
r = voz.perguntar("que horas são", origem="voz-celular")
assert r == {"texto": "ok"}, r
assert not any(u.endswith("/cancelar") for u in posts), posts
# 2) Ctrl DURANTE o pedido cancela na hora
posts.clear(); voz.bip = lambda *_: None
threading.Timer(0.1, lambda: voz._ao_ctrl(None)).start()
t0 = time.time(); r = voz.perguntar("pergunta longa")
assert r == {"cancelado": True} and time.time() - t0 < 0.35, (r, time.time() - t0)
assert any(u.endswith("/cancelar") for u in posts)
# 3) limpar() tira markdown e emojis
assert voz.limpar("**Olá** 😀 _mundo_") == "Olá mundo", voz.limpar("**Olá** 😀 _mundo_")
# 4) frase "fala pelo celular" é detectada e removida
assert voz.FALA_NO_CELULAR.search("que horas são, fala pelo celular")
assert voz.FALA_NO_CELULAR.sub("", "que horas são, fala pelo celular").strip() == "que horas são"
# 5) pedido feito pelo celular responde NO celular (padrão); "fala no PC" inverte
assert voz.onde_responder_celular("que horas são") is True
assert voz.onde_responder_celular("que horas são, fala no pc") is False
assert voz.FALA_NO_PC.sub("", "que horas são, fala no pc").strip() == "que horas são"
# 6) velocidade e pronúncia
assert voz.velocidade_numero() > 1
assert "léd" in voz.adaptar_para_voz("Liga o LED", "pt-BR-AntonioNeural")
assert voz.adaptar_para_voz("tudo ok no PC") == "tudo okei no pecê"
print("voz.py: 6 testes OK")
