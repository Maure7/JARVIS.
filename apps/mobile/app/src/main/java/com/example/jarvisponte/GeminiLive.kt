package com.example.jarvisponte

import android.annotation.SuppressLint
import android.content.Context
import android.media.*
import android.media.audiofx.AcousticEchoCanceler
import android.media.audiofx.NoiseSuppressor
import android.os.SystemClock
import android.util.Base64
import android.util.Log
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import kotlin.math.sqrt

/**
 * CONVERSA COM O GEMINI LIVE (voz e inteligência do celular), no mesmo esquema do IAPod:
 *  1) pede ao cérebro (PC) um token temporário: a chave do Google nunca fica no celular;
 *  2) abre um WebSocket direto com o Google e manda o microfone em pedaços de 100 ms (PCM 16 kHz);
 *  3) toca a resposta enquanto ela chega (PCM 24 kHz); falar por cima interrompe;
 *  4) quando o Gemini quer agir (luz, Moodle, notas, clima), pede uma ferramenta: repassamos ao cérebro,
 *     que executa com as regras de sempre (Protocolo Zero etc.), e devolvemos o resultado;
 *  5) depois da resposta, continua ouvindo alguns segundos (conversa) e encerra no silêncio.
 * Sem PC, sem internet, sem cota ou com o Protocolo Zero: conversar() devolve false e o caminho antigo assume.
 */
class GeminiLive(private val ctx: Context, private val cfg: Config, private val avisar: (String) -> Unit) {
    companion object {
        private const val TAXA_MIC = 16_000
        private const val TAXA_VOZ = 24_000
        private const val BLOCO = 1_600            // 100 ms
        private const val MAX_SESSAO_MS = 5 * 60_000L
        private const val URL_WS = "wss://generativelanguage.googleapis.com/ws/" +
            "google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token="
        private val cliente by lazy { OkHttpClient.Builder().pingInterval(20, TimeUnit.SECONDS).readTimeout(0, TimeUnit.MILLISECONDS).build() }
    }

    @Volatile private var ativo = true
    @Volatile private var pronto = false
    @Volatile private var falhouAntes = false
    @Volatile private var encerrarAposTurno = false
    @Volatile private var ferramentasPendentes = 0
    @Volatile private var ultimaAtividade = 0L
    @Volatile private var motivo = ""
    private var ws: WebSocket? = null
    private var interromper = true
    private var conversaMs = 8_000L

    // ---- saída de voz ----
    private val fila = LinkedBlockingQueue<ByteArray>()
    private var faixa: AudioTrack? = null
    private val travaFaixa = Any()
    @Volatile private var quadrosEscritos = 0L
    @Volatile private var geracaoVoz = 0      // muda quando você interrompe: o pedaço que estava tocando é descartado
    private fun tocando(): Boolean = synchronized(travaFaixa) {
        val f = faixa ?: return false
        fila.isNotEmpty() || quadrosEscritos - (f.playbackHeadPosition.toLong() and 0xFFFFFFFFL) > TAXA_VOZ / 50
    }

    // ---- o que foi dito (vai para o histórico do painel) ----
    private val voceDisse = StringBuilder()
    private val eleDisse = StringBuilder()

    /** Conversa inteira. true = o Gemini atendeu; false = não deu para começar (use o caminho antigo). */
    @SuppressLint("MissingPermission")
    /** somAte: até quando (elapsedRealtime) toca o som de início do Zezé; nesse tempo vai silêncio ao Google. */
    fun conversar(previo: List<ShortArray>, somAte: Long = 0L): Boolean {
        // O microfone começa a gravar ANTES de pedir a sessão ao PC. Antes, o ~1 s em que o PC pedia o token ao
        // Google era perdido: quem falava logo depois do "Mega Brain" tinha a primeira metade da frase cortada.
        val futura = java.util.concurrent.FutureTask<JSONObject?> { pedirSessao() }
        Thread(futura, "GeminiSessao").start()

        val am = ctx.getSystemService(AudioManager::class.java)
        val modoAntes = am.mode
        // Modo "chamada" com alto-falante: é o que liga o cancelamento de eco de verdade (o Jarvis não ouve a si mesmo)

        val minimo = AudioRecord.getMinBufferSize(TAXA_MIC, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        val mic = AudioRecord(MediaRecorder.AudioSource.VOICE_COMMUNICATION, TAXA_MIC, AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT, maxOf(minimo, BLOCO * 8))
        mic.startRecording()
        val espera = ArrayDeque<ShortArray>().apply { previo.takeLast(10).forEach { addLast(it) } }
        val bufIni = ShortArray(BLOCO); val t0 = SystemClock.elapsedRealtime()
        // grava enquanto a sessão chega E enquanto o som do Zezé toca (no modo chamada ele ficaria mudo)
        while ((!futura.isDone || SystemClock.elapsedRealtime() < somAte) && SystemClock.elapsedRealtime() - t0 < 12_000) {
            val n = mic.read(bufIni, 0, BLOCO)
            if (n > 0) { espera.addLast(if (SystemClock.elapsedRealtime() < somAte) ShortArray(n) else bufIni.copyOf(n)); while (espera.size > 120) espera.removeFirst() }
        }
        val sessao = runCatching { futura.get(1, java.util.concurrent.TimeUnit.SECONDS) }.getOrNull()
        if (sessao == null) {
            runCatching { mic.stop() }; mic.release()
            am.clearCommunicationDevice(); am.mode = modoAntes
            return false
        }
        // modo chamada com alto-falante: liga o cancelamento de eco (só agora, depois do som de início)
        am.mode = AudioManager.MODE_IN_COMMUNICATION
        am.availableCommunicationDevices.firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER }?.let { am.setCommunicationDevice(it) }
        interromper = sessao.optBoolean("interromper", true)
        conversaMs = (sessao.optDouble("conversaSegundos", 4.5).coerceIn(0.0, 60.0) * 1000).toLong()
        EstadoJarvis.persona = sessao.optString("persona", EstadoJarvis.persona)
        val eco = if (AcousticEchoCanceler.isAvailable()) AcousticEchoCanceler.create(mic.audioSessionId)?.apply { setEnabled(true) } else null
        val ruidoFx = if (NoiseSuppressor.isAvailable()) NoiseSuppressor.create(mic.audioSessionId)?.apply { setEnabled(true) } else null
        val minSaida = AudioTrack.getMinBufferSize(TAXA_VOZ, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT)
        faixa = AudioTrack.Builder()
            .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
            .setAudioFormat(AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT).setSampleRate(TAXA_VOZ)
                .setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
            .setBufferSizeInBytes(maxOf(minSaida, TAXA_VOZ / 5 * 2)).setTransferMode(AudioTrack.MODE_STREAM).build()
            .also { it.play() }
        val tocador = Thread({ tocar() }, "GeminiVoz").apply { isDaemon = true; start() }

        val inicio = SystemClock.elapsedRealtime()
        ultimaAtividade = inicio
        EstadoJarvis.definir(EstadoJarvis.Estado.PENSANDO)
        avisar("Gemini: conectando…")
        ws = cliente.newWebSocket(Request.Builder().url(URL_WS + URLEncoder.encode(sessao.getString("token"), "UTF-8")).build(), ouvinte(sessao.getJSONObject("setup")))

        // enquanto conecta, o microfone continua gravando (o começo do pedido não se perde): vai tudo assim que ficar pronto
        val buf = ShortArray(BLOCO)
        var ruido = 300.0
        // portão de voz: enquanto ele fala, só a SUA voz interrompe (tecla, cadeira e batidas não)
        var vozSeguida = 0; var portaoAberto = false; var ultimaVoz = 0L
        val antesDoPortao = ArrayDeque<ShortArray>()
        try {
            while (ativo) {
                val n = mic.read(buf, 0, BLOCO); if (n <= 0) continue
                val agora = SystemClock.elapsedRealtime()
                val bloco = if (agora < somAte) ShortArray(n) else buf.copyOf(n)   // o som do Zezé não vai para o Google
                val nivel = rms(bloco)
                if (nivel < ruido * 2) ruido = ruido * 0.97 + nivel * 0.03
                val falandoAgora = tocando()
                if (!falandoAgora && nivel > maxOf(ruido * 3, 500.0)) {
                    ultimaAtividade = agora
                    if (pronto) { EstadoJarvis.definir(EstadoJarvis.Estado.OUVINDO); EstadoJarvis.nivel = ((nivel - ruido) / 3000).toFloat().coerceIn(0f, 1f) }
                }
                if (!pronto) {
                    espera.addLast(bloco); while (espera.size > 120) espera.removeFirst()
                    if (falhouAntes || agora - inicio > 5_000) { if (!falhouAntes) motivo = "o Google não respondeu em 5 s"; falhouAntes = true; break }
                    continue
                }
                while (espera.isNotEmpty()) enviarAudio(espera.removeFirst())
                if (!falandoAgora) {
                    portaoAberto = false; vozSeguida = 0; antesDoPortao.clear()
                    enviarAudio(bloco)
                } else if (interromper) {
                    // ele está falando: o som só passa depois de 300 ms seguidos com cara de voz.
                    // Até lá vai silêncio no lugar, e o Google não "ouve" o estalo da tecla nem o ranger da cadeira.
                    if (pareceVoz(bloco, nivel, ruido)) { vozSeguida++; ultimaVoz = agora } else vozSeguida = 0
                    if (!portaoAberto) {
                        antesDoPortao.addLast(bloco); while (antesDoPortao.size > 4) antesDoPortao.removeFirst()
                        if (vozSeguida >= 3) { portaoAberto = true; while (antesDoPortao.isNotEmpty()) enviarAudio(antesDoPortao.removeFirst()) }
                        else enviarAudio(ShortArray(bloco.size))
                    } else {
                        enviarAudio(bloco)
                        if (agora - ultimaVoz > 700) { portaoAberto = false; vozSeguida = 0 }
                    }
                }
                // sem interrupção (interromper = false): o microfone fica mudo enquanto ele fala
                if (falandoAgora || ferramentasPendentes > 0) ultimaAtividade = agora
                if (!falandoAgora && EstadoJarvis.estado == EstadoJarvis.Estado.FALANDO) EstadoJarvis.definir(EstadoJarvis.Estado.OUVINDO)
                val calado = agora - ultimaAtividade
                if (encerrarAposTurno && !falandoAgora && ferramentasPendentes == 0 && calado > 1_200) { motivo = "fim"; break }
                if (calado > conversaMs && !falandoAgora && ferramentasPendentes == 0) { motivo = "silêncio"; break }
                if (agora - inicio > MAX_SESSAO_MS) { motivo = "tempo máximo"; break }
            }
        } catch (e: Exception) {
            motivo = "erro: ${e.message}"
        } finally {
            ativo = false
            registrarConversa()
            runCatching { ws?.close(1000, "fim") }
            runCatching { mic.stop() }; mic.release(); eco?.release(); ruidoFx?.release()
            tocador.interrupt()
            synchronized(travaFaixa) { runCatching { faixa?.stop() }; faixa?.release(); faixa = null }
            fila.clear()
            am.clearCommunicationDevice(); am.mode = modoAntes
            Log.i("JarvisGemini", "sessão encerrada: $motivo")
            // falha do Gemini vai para o histórico do painel (para descobrir o motivo sem o cabo USB)
            if (falhouAntes || motivo.startsWith("erro") || motivo.startsWith("falha") || motivo.startsWith("o Google") || motivo.startsWith("Google")) {
                val m = motivo; Fundo.rede { postarAoPc("/live/registro", JSONObject().put("erro", m.take(300)), 3000) }
            }
            avisar("Gemini: conversa encerrada ($motivo)")
            EstadoJarvis.definir(EstadoJarvis.Estado.OCIOSO)
        }
        return !(falhouAntes && !pronto)
    }

    // ---------------- cérebro (PC) ----------------
    private fun postarAoPc(rota: String, corpo: JSONObject, timeout: Int = 8000): Pair<Int, JSONObject?> = try {
        val c = URL("http://${Destino.host(cfg)}:${cfg.porta}$rota").openConnection() as HttpURLConnection
        c.requestMethod = "POST"; c.doOutput = true; c.connectTimeout = 2500; c.readTimeout = timeout
        c.setRequestProperty("Authorization", "Bearer ${cfg.token}")
        c.setRequestProperty("Content-Type", "application/json; charset=utf-8")
        c.outputStream.use { it.write(corpo.toString().toByteArray()) }
        val codigo = c.responseCode
        val texto = (if (codigo in 200..299) c.inputStream else c.errorStream)?.bufferedReader()?.use { it.readText() }
        c.disconnect()
        Pair(codigo, texto?.let { runCatching { JSONObject(it) }.getOrNull() })
    } catch (e: Exception) { Pair(-1, null) }

    private fun pedirSessao(): JSONObject? {
        val (codigo, r) = postarAoPc("/live/sessao", JSONObject(), 10_000)
        if (codigo != 200 || r?.optBoolean("ok") != true) {
            val porque = r?.optString("erro").takeUnless { it.isNullOrBlank() } ?: if (codigo == -1) "PC fora do ar" else "código $codigo"
            Registro.add("gemini", "sem Gemini: $porque (uso o caminho antigo)"); avisar("Gemini indisponível: $porque")
            return null
        }
        return r
    }

    private fun registrarConversa() {
        val (voce, ele) = synchronized(voceDisse) {
            Pair(voceDisse.toString().trim(), eleDisse.toString().trim()).also { voceDisse.clear(); eleDisse.clear() }
        }
        if (voce.isEmpty() && ele.isEmpty()) return
        Fundo.rede { postarAoPc("/live/registro", JSONObject().put("voce", voce).put("resposta", ele), 3000) }
    }

    // ---------------- Google (WebSocket) ----------------
    private fun enviar(o: JSONObject) { ws?.send(o.toString()) }
    /**
     * Este bloco (100 ms) parece voz? Forte o bastante acima do ruído da sala, sem ser um estalo
     * (tecla e batida: pico muito maior que a média) e com o ritmo de cruzamentos por zero da fala.
     */
    private fun pareceVoz(b: ShortArray, nivel: Double, ruido: Double): Boolean {
        if (nivel < maxOf(ruido * 4, 900.0)) return false
        var pico = 0; var cruzamentos = 0
        for (i in b.indices) {
            val a = Math.abs(b[i].toInt()); if (a > pico) pico = a
            if (i > 0 && (b[i] >= 0) != (b[i - 1] >= 0)) cruzamentos++
        }
        val crista = pico / nivel
        val taxaCruz = cruzamentos.toDouble() / b.size
        return crista < 7.0 && taxaCruz in 0.01..0.22
    }

    private fun enviarAudio(b: ShortArray) {
        val bytes = ByteArray(b.size * 2)
        for (i in b.indices) { bytes[i * 2] = (b[i].toInt() and 0xFF).toByte(); bytes[i * 2 + 1] = (b[i].toInt() shr 8).toByte() }
        enviar(JSONObject().put("realtimeInput", JSONObject().put("audio",
            JSONObject().put("data", Base64.encodeToString(bytes, Base64.NO_WRAP)).put("mimeType", "audio/pcm;rate=$TAXA_MIC"))))
    }

    private fun ouvinte(setup: JSONObject) = object : WebSocketListener() {
        override fun onOpen(w: WebSocket, r: Response) { w.send(JSONObject().put("setup", setup).toString()) }
        override fun onMessage(w: WebSocket, texto: String) = tratar(texto)
        override fun onMessage(w: WebSocket, bytes: ByteString) = tratar(bytes.utf8())
        override fun onClosing(w: WebSocket, codigo: Int, razao: String) {
            if (!pronto) falhouAntes = true
            if (ativo) { motivo = "o Google encerrou ($codigo ${razao.take(80)})"; Registro.add("gemini", motivo) }
            ativo = false
        }
        override fun onFailure(w: WebSocket, t: Throwable, r: Response?) {
            if (!pronto) falhouAntes = true
            if (ativo) { motivo = "falha de conexão: ${t.message}"; Registro.add("gemini", motivo) }
            ativo = false
        }
    }

    private fun tratar(bruto: String) {
        val m = runCatching { JSONObject(bruto) }.getOrNull() ?: return
        if (m.has("setupComplete")) {
            pronto = true; ultimaAtividade = SystemClock.elapsedRealtime()
            EstadoJarvis.definir(EstadoJarvis.Estado.OUVINDO); avisar("Gemini: ouvindo")
        }
        m.optJSONObject("serverContent")?.let { c ->
            ultimaAtividade = SystemClock.elapsedRealtime()
            if (c.optBoolean("interrupted")) calar()
            c.optJSONObject("inputTranscription")?.optString("text")?.let { if (it.isNotBlank()) synchronized(voceDisse) { voceDisse.append(it) } }
            c.optJSONObject("outputTranscription")?.optString("text")?.let { synchronized(voceDisse) { if (it.isNotBlank() && !eleDisse.endsWith(it)) eleDisse.append(it) } }
            c.optJSONObject("modelTurn")?.optJSONArray("parts")?.let { partes ->
                for (i in 0 until partes.length()) {
                    val dado = partes.optJSONObject(i)?.optJSONObject("inlineData") ?: continue
                    if (!dado.optString("mimeType").startsWith("audio/pcm")) continue
                    fila.add(Base64.decode(dado.optString("data"), Base64.DEFAULT))
                    EstadoJarvis.definir(EstadoJarvis.Estado.FALANDO)
                }
            }
            if (c.optBoolean("turnComplete")) registrarConversa()
        }
        m.optJSONObject("toolCall")?.optJSONArray("functionCalls")?.let { executar(it) }
        if (m.has("goAway")) { encerrarAposTurno = true }
        m.optJSONObject("error")?.let { motivo = "Google: ${it.optString("message").take(80)}"; Registro.add("gemini", motivo); ativo = false }
    }

    /** O Gemini pediu para agir: o cérebro executa e a resposta volta para ele contar o resultado. */
    private fun executar(chamadas: JSONArray) {
        ferramentasPendentes++
        EstadoJarvis.definir(EstadoJarvis.Estado.PENSANDO)
        Fundo.rede {
            val respostas = JSONArray()
            try {
                for (i in 0 until chamadas.length()) {
                    val ch = chamadas.getJSONObject(i)
                    val nome = ch.optString("name")
                    avisar("Gemini: $nome")
                    val (codigo, r) = postarAoPc("/live/ferramenta", JSONObject().put("nome", nome).put("args", ch.optJSONObject("args") ?: JSONObject()), 20_000)
                    val resultado = r?.optJSONObject("resultado") ?: JSONObject().put("erro", if (codigo == -1) "o computador não respondeu" else "falhou ($codigo)")
                    if (resultado.optBoolean("encerrar")) encerrarAposTurno = true
                    if (resultado.optBoolean("surdo")) Surdo.definir(ctx, true)   // "protocolo surdo": para de atender após responder
                    respostas.put(JSONObject().put("id", ch.optString("id")).put("name", nome).put("response", resultado))
                }
                enviar(JSONObject().put("toolResponse", JSONObject().put("functionResponses", respostas)))
            } finally { ferramentasPendentes--; ultimaAtividade = SystemClock.elapsedRealtime() }
        }
    }

    // ---------------- tocar a voz ----------------
    private fun tocar() {
        try {
            while (ativo || fila.isNotEmpty()) {
                val pedaco = fila.poll(100, TimeUnit.MILLISECONDS) ?: continue
                EstadoJarvis.nivel = nivelSaida(pedaco)
                val f = synchronized(travaFaixa) { faixa } ?: break
                val minha = geracaoVoz
                var feito = 0
                while (feito < pedaco.size && ativo && minha == geracaoVoz) {
                    val n = f.write(pedaco, feito, pedaco.size - feito)
                    if (n <= 0) break
                    feito += n
                }
                synchronized(travaFaixa) { if (minha == geracaoVoz) quadrosEscritos += feito / 2 }
            }
        } catch (_: InterruptedException) { }
    }
    /** Você falou por cima: para de tocar na hora. */
    private fun calar() {
        geracaoVoz++
        fila.clear()
        synchronized(travaFaixa) { faixa?.let { it.pause(); it.flush(); it.play() }; quadrosEscritos = 0 }
        EstadoJarvis.definir(EstadoJarvis.Estado.OUVINDO)
    }

    private fun rms(b: ShortArray): Double { var s = 0.0; for (x in b) s += x * x.toDouble(); return sqrt(s / maxOf(1, b.size)) }
    private fun nivelSaida(p: ByteArray): Float {
        var s = 0.0; var i = 0
        while (i + 1 < p.size) { val v = ((p[i + 1].toInt() shl 8) or (p[i].toInt() and 0xFF)).toShort().toDouble(); s += v * v; i += 8 }
        return (sqrt(s / maxOf(1, p.size / 8)) / 6000).toFloat().coerceIn(0f, 1f)
    }
}
