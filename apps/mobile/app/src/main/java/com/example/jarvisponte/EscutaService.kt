package com.example.jarvisponte

import android.Manifest
import android.annotation.SuppressLint
import android.app.*
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.media.*
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.util.Log
import org.json.JSONObject
import org.vosk.Model
import org.vosk.Recognizer
import org.vosk.android.StorageService
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.math.sqrt

/**
 * ESCUTA "tipo Alexa" (Fase 3), com a tela apagada.
 * 1) Vosk (offline) ouve o tempo todo esperando "Jarvis" ou "Mega Brain"
 *    -> com o Gemini ligado, a conversa inteira vai para o Gemini Live (GeminiLive.kt); o resto abaixo é o plano B
 * 2) bip -> o reconhecimento OFFLINE do Android (no aparelho, nada vai ao Google) transcreve o pedido
 * 3) manda só o TEXTO ao PC (porta 7779) -> a resposta volta e é falada AQUI, pelo TTS do Android
 *    Sem reconhecimento no aparelho: grava o áudio e manda ao Whisper do PC (caminho antigo)
 * 4) PC fora do ar: o próprio celular resolve liga/desliga a luz e avisa "ligue o PC"
 */
class EscutaService : Service() {
    companion object {
        @Volatile var status = "escuta parada"
        var aoMudarStatus: ((String) -> Unit)? = null
        private const val CANAL = "escuta"
        private const val TAXA = 16_000
        private const val BLOCO = 1_600 // 100 ms
        fun iniciar(ctx: Context) = ctx.startForegroundService(Intent(ctx, EscutaService::class.java))
        fun parar(ctx: Context) = ctx.stopService(Intent(ctx, EscutaService::class.java))

        // Variações que o Vosk (modelo em português) costuma ouvir para os nomes
        // Como o modelo pequeno em português "ouve" os nomes (descoberto em 24/11: Jarvis -> "jardim")
        val ATIVACAO = Regex("\\b(jarvis|jarves|jarbas|jardim|jardins|jarvi|garvis|jervis|mega)\\b")
        // Vocabulário restrito para a ativação: o Vosk escolhe só entre estas palavras e "[unk]" (qualquer outra coisa).
        // Muito mais preciso do que reconhecimento livre. Palavras fora do vocabulário do modelo são ignoradas.
        const val GRAMATICA = "[\"jardim\", \"jardins\", \"jarbas\", \"jarvis\", \"mega\", \"[unk]\"]"
        /** Palavras que o reconhecimento do Android deve preferir (comandos, nomes e cores). */
        val VOCABULARIO = arrayListOf("Jarvis", "Mega Brain", "anota", "anote", "mude", "mude a cor", "a cor", "LED", "luz", "luz do quarto", "fita",
            "acende", "apaga", "liga", "desliga", "brilho", "vermelho", "azul", "verde", "amarelo", "roxo", "rosa", "branco",
            "laranja", "lilás", "ciano", "Moodle", "trabalhos", "TCC", "FOUX", "protocolo zero", "tema", "Inter")
        private val LIGAR = Regex("\\b(liga|ligar|ligue|acende|acenda|acender)\\b.*\\b(luz|luzes|led|leds|leite|fita|quarto)\\b")
        private val DESLIGAR = Regex("\\b(desliga|desligar|desligue|apaga|apague|apagar)\\b.*\\b(luz|luzes|led|leds|leite|fita|quarto)\\b")
    }

    private lateinit var cfg: Config
    @Volatile private var rodando = false
    private var trava: PowerManager.WakeLock? = null
    private var tts: TextToSpeech? = null
    private val tom by lazy { ToneGenerator(AudioManager.STREAM_MUSIC, 85) }
    private var ledProprio: Led? = null
    private val principal = Handler(Looper.getMainLooper())
    private var reconhecedor: SpeechRecognizer? = null

    private fun avisar(s: String) {
        status = s; aoMudarStatus?.invoke(s); Registro.add("escuta", s)
        getSystemService(NotificationManager::class.java).notify(2, notificacao(s))
    }
    private fun notificacao(t: String): Notification {
        val abrir = PendingIntent.getActivity(this, 1, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        return Notification.Builder(this, CANAL).setContentTitle("Jarvis está ouvindo").setContentText(t)
            .setSmallIcon(android.R.drawable.ic_btn_speak_now).setOngoing(true).setContentIntent(abrir).build()
    }

    override fun onCreate() {
        super.onCreate()
        cfg = Config(this)
        Surdo.carregar(this)
        getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(CANAL, "Escuta do Jarvis", NotificationManager.IMPORTANCE_LOW))
        tts = TextToSpeech(this) { ok -> if (ok == TextToSpeech.SUCCESS) tts?.language = Locale("pt", "BR") }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        startForeground(2, notificacao("Preparando…"), ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
        if (!rodando) {
            rodando = true
            trava = (getSystemService(POWER_SERVICE) as PowerManager)
                .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "jarvis:escuta").apply { acquire() }
            avisar("Preparando o modelo de voz (só demora na primeira vez)…")
            StorageService.unpack(this, "model-pt", "model",
                { model: Model -> Thread({ laco(model) }, "escuta").start() },
                { e: java.io.IOException -> avisar("Modelo de voz não encontrado: ${e.message}") })
        }
        return START_STICKY
    }

    override fun onDestroy() {
        rodando = false
        trava?.let { if (it.isHeld) it.release() }
        tts?.shutdown(); ledProprio?.fechar()
        principal.post { reconhecedor?.destroy(); reconhecedor = null }
        avisar("escuta parada")
        EstadoJarvis.definir(EstadoJarvis.Estado.PARADO)
        super.onDestroy()
    }
    override fun onBind(intent: Intent?): IBinder? = null

    // ---------------- laço de escuta ----------------
    @SuppressLint("MissingPermission")
    private fun laco(model: Model) {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) { avisar("Sem permissão de microfone"); return }
        val minimo = AudioRecord.getMinBufferSize(TAXA, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        // Fonte "MIC" (padrão desde 25/11): no Samsung ela já vem com ganho automático, capta bem a 2-3 m.
        // A "VOICE_RECOGNITION" antiga é crua e baixa: só ouvia de perto.
        val fonte = if (cfg.fonteMicLonge) MediaRecorder.AudioSource.MIC else MediaRecorder.AudioSource.VOICE_RECOGNITION
        val mic = AudioRecord(fonte, TAXA, AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT, maxOf(minimo, BLOCO * 4))
        val agc = if (cfg.fonteMicLonge && android.media.audiofx.AutomaticGainControl.isAvailable())
            android.media.audiofx.AutomaticGainControl.create(mic.audioSessionId)?.apply { setEnabled(true) } else null
        val ganho = cfg.ganhoEscuta / 2f   // 1..8 no modo dev -> 0,5x..4x (padrão 6 = 3x)
        val rec = Recognizer(model, TAXA.toFloat(), GRAMATICA)   // só para o nome
        val recLivre = Recognizer(model, TAXA.toFloat())         // só durante o pedido (reserva se o PC cair)
        var recSurdo: Recognizer? = null
        var esperandoSenha = 0L                                   // depois de "desativar protocolo surdo": até quando vale a senha                         // só no modo descanso: espera a frase de saída
        val buf = ShortArray(BLOCO)
        val antes = ArrayDeque<ShortArray>()        // últimos ~1,2 s (para não perder o começo do pedido)
        var ruido = 300.0                            // nível de ruído do quarto (aprende sozinho)
        var esperaAte = 0L                           // pausa curta depois de cada pedido
        var ultimoMostrado = ""; var ultimoAviso = 0L   // diagnóstico: o que o Vosk está ouvindo
        mic.startRecording()
        avisar("Ouvindo… diga \"Jarvis\" ou \"Mega Brain\"")
        EstadoJarvis.definir(EstadoJarvis.Estado.OCIOSO)
        try {
            while (rodando) {
                val n = mic.read(buf, 0, BLOCO); if (n <= 0) continue
                val bloco = amplificar(buf.copyOf(n), ganho)   // voz de longe fica no volume que o Vosk entende
                antes.addLast(bloco); while (antes.size > 12) antes.removeFirst()
                val nivel = rms(bloco)
                if (nivel < ruido * 2) ruido = ruido * 0.98 + nivel * 0.02
                if (System.currentTimeMillis() < esperaAte) continue

                // MODO DESCANSO / PROTOCOLO SURDO: não atende ninguém; só presta atenção na frase de saída
                if (Surdo.ativo) {
                    val rs = recSurdo ?: Recognizer(model, TAXA.toFloat()).also { recSurdo = it }
                    val fimS = rs.acceptWaveForm(bloco, n)
                    val ts = JSONObject(if (fimS) rs.result else rs.partialResult).optString(if (fimS) "text" else "partial")
                    val agoraS = System.currentTimeMillis()
                    // "desativar protocolo surdo" -> bip e espera a senha por 8 s ("abracadabra")
                    if (fimS && ts.isNotBlank() && !Surdo.temSenha(ts, cfg.senhaSurdo) && Surdo.ehPedidoDeSaida(ts)) {
                        rs.reset(); esperandoSenha = agoraS + 8_000
                        bip(ToneGenerator.TONE_PROP_BEEP, 100)
                        avisar("Modo descanso: diga a senha")
                        continue
                    }
                    val liberou = ts.isNotBlank() && (Surdo.ehFraseDeSaida(ts, cfg.senhaSurdo) ||
                        (agoraS < esperandoSenha && Surdo.temSenha(ts, cfg.senhaSurdo)))
                    if (fimS && agoraS >= esperandoSenha && esperandoSenha > 0) { esperandoSenha = 0; avisar("Modo descanso") }
                    if (liberou) {
                        esperandoSenha = 0
                        rs.reset(); rec.reset()
                        Surdo.definir(this, false)
                        bip(ToneGenerator.TONE_PROP_ACK, 150)
                        avisar("Protocolo surdo desativado. Ouvindo… diga \"Jarvis\" ou \"Mega Brain\"")
                        esperaAte = System.currentTimeMillis() + 800
                    } else if (fimS) rs.reset()
                    continue
                }

                val fim = rec.acceptWaveForm(bloco, n)
                val texto = JSONObject(if (fim) rec.result else rec.partialResult).optString(if (fim) "text" else "partial").lowercase()
                // DIAGNÓSTICO: mostra na tela (e no logcat) o que o Vosk entendeu
                if (texto.isNotBlank() && texto != ultimoMostrado && System.currentTimeMillis() - ultimoAviso > 400) {
                    ultimoMostrado = texto; ultimoAviso = System.currentTimeMillis()
                    Log.i("JarvisEscuta", "ouvi: $texto")
                    avisar("Ouvindo… (entendi: \"${texto.takeLast(60)}\")")
                }
                if (texto.isNotEmpty() && ATIVACAO.containsMatchIn(texto)) {
                    rec.reset()
                    // App aberto em outra página (LED/PC): só o Display atende por voz
                    if (EstadoJarvis.escutaBloqueada) { Log.i("JarvisEscuta", "ignorado: fora do Display"); continue }
                    EstadoJarvis.definir(EstadoJarvis.Estado.OUVINDO)
                    // 0º) GEMINI LIVE: voz e inteligência do Google, conversa de verdade (GeminiLive.kt).
                    //     Sem PC, internet, cota, ou com Protocolo Zero: cai no caminho antigo logo abaixo.
                    val zeze = sortearConjunto()   // alterna: bips normais numa conversa, os do Zezé na outra
                    var jaTocouInicio = false
                    if (cfg.usarGemini) {
                        mic.stop()
                        val somAte = bipInicio(zeze); jaTocouInicio = true
                        val atendeu = GeminiLive(this, cfg) { avisar(it) }.conversar(antes.toList(), somAte)
                        if (zeze && atendeu) bipFinal(zeze)
                        if (atendeu) {
                            antes.clear(); rec.reset()
                            esperaAte = System.currentTimeMillis() + 800
                            mic.startRecording()
                            avisar("Ouvindo… diga \"Jarvis\" ou \"Mega Brain\"")
                            continue
                        }
                    }
                    // 1º) reconhecimento do próprio Android, no aparelho (rápido e offline)
                    mic.stop()                       // o reconhecedor do Android precisa do microfone
                    if (!jaTocouInicio) bipInicio(zeze, esperar = true)
                    avisar("Ouvindo o pedido…")
                    val falado = ouvirNoAparelho()
                    if (falado != null) {
                        antes.clear(); rec.reset()
                        if (falado.isBlank()) { EstadoJarvis.erro(); if (zeze) bipFinal(zeze) else bip(ToneGenerator.TONE_PROP_NACK, 160) }
                        else { bipFinal(zeze); tratarTexto(falado) }
                        esperaAte = System.currentTimeMillis() + 1500
                        mic.startRecording()
                        avisar("Ouvindo… diga \"Jarvis\" ou \"Mega Brain\"")
                        continue
                    }
                    // 2º) reserva: grava o áudio e o Whisper do PC transcreve
                    mic.startRecording()
                    avisar("Gravando o pedido…")
                    recLivre.reset()
                    val (pcm, textoLocal) = gravarPedido(mic, recLivre, antes.toList(), ruido)
                    antes.clear(); rec.reset()
                    if (pcm == null) { EstadoJarvis.erro(); if (zeze) bipFinal(zeze) else bip(ToneGenerator.TONE_PROP_NACK, 160); avisar("Ouvindo…"); continue }
                    bipFinal(zeze)
                    mic.stop()                       // não ouvir a própria resposta
                    tratar(pcm, textoLocal)
                    esperaAte = System.currentTimeMillis() + 1500
                    mic.startRecording()
                    avisar("Ouvindo… diga \"Jarvis\" ou \"Mega Brain\"")
                }
            }
        } finally {
            mic.stop(); mic.release(); agc?.release(); rec.close(); recLivre.close(); recSurdo?.close(); model.close()
        }
    }

    /**
     * Grava o pedido como a Alexa: depois do nome, espera você COMEÇAR a falar (até 6 s)
     * e encerra quando você termina. Dois detectores de fala juntos:
     *  - volume (limite baixo e adaptativo ao ruído do quarto)
     *  - o próprio Vosk: se reconheceu qualquer palavra, é fala; e o "fim de frase" dele encerra.
     * (Antes, só o volume com limite alto: a voz real do A15 não passava, só o eco do bip.)
     */
    private fun gravarPedido(mic: AudioRecord, rec: Recognizer, antes: List<ShortArray>, ruido: Double): Pair<ByteArray?, String> {
        val saida = ByteArrayOutputStream()
        antes.forEach { escrever(saida, it) }
        val buf = ShortArray(BLOCO)
        repeat(3) { mic.read(buf, 0, BLOCO) }             // ~300 ms descartados: o eco do bip
        val limiar = maxOf(ruido * 2.0, 120.0)
        var falou = false; var quietos = 0; var blocos = 0; var blocosFala = 0
        var textoParcial = ""; var maiorNivel = 0.0
        val partes = StringBuilder()
        while (rodando && blocos < 150) {
            val n = mic.read(buf, 0, BLOCO); if (n <= 0) continue
            val b = buf.copyOf(n); blocos++
            escrever(saida, b)
            val nivel = rms(b); if (nivel > maiorNivel) maiorNivel = nivel
            EstadoJarvis.nivel = ((nivel - ruido) / (limiar * 5)).toFloat().coerceIn(0f, 1f) // o anel reage à voz
            val fimDeFrase = rec.acceptWaveForm(b, n)
            if (fimDeFrase) {
                val t = JSONObject(rec.result).optString("text")
                if (t.isNotBlank()) { partes.append(' ').append(t); falou = true }
            } else {
                textoParcial = JSONObject(rec.partialResult).optString("partial")
                if (textoParcial.isNotBlank()) falou = true
            }
            if (nivel > limiar) { blocosFala++; if (blocosFala >= 2) falou = true; quietos = 0 }
            else { quietos++; if (!falou) blocosFala = 0 }
            if (blocos % 5 == 0) avisar("Gravando… nível ${nivel.toInt()} / limite ${limiar.toInt()}")
            if (falou && (quietos >= 7 || (fimDeFrase && quietos >= 4))) break    // terminou de falar (~0,7 s de silêncio)
            if (!falou && blocos >= 60) break                                      // 6 s e nada: desiste
        }
        partes.append(' ').append(JSONObject(rec.finalResult).optString("text"))
        val texto = partes.toString().trim().lowercase()
        Log.i("JarvisEscuta", "pedido: falou=$falou blocos=$blocos maior=${maiorNivel.toInt()} limiar=${limiar.toInt()} texto='$texto'")
        return Pair(if (falou) saida.toByteArray() else null, texto)
    }

    private fun tratar(pcm: ByteArray, textoLocal: String) {
        avisar("Enviando ao PC…")
        EstadoJarvis.definir(EstadoJarvis.Estado.PENSANDO)
        try {
            val c = URL("http://${cfg.host}:7779/transcrever").openConnection() as HttpURLConnection
            c.connectTimeout = 3000; c.readTimeout = 120_000
            c.requestMethod = "POST"; c.doOutput = true
            c.setRequestProperty("Authorization", "Bearer ${cfg.token}")
            c.setRequestProperty("Content-Type", "application/octet-stream")
            c.outputStream.use { it.write(pcm) }
            val codigo = c.responseCode
            if (codigo == 401) { EstadoJarvis.erro(); avisar("Token recusado pelo PC"); bip(ToneGenerator.TONE_PROP_NACK, 160); c.disconnect(); return }
            // PC ligado mas recusou o áudio (ex.: tamanho inválido): não é "PC desligado"
            if (codigo != 200) { EstadoJarvis.erro(); avisar("O PC recusou o áudio (código $codigo)"); bip(ToneGenerator.TONE_PROP_NACK, 160); c.disconnect(); return }
            val r = JSONObject(c.inputStream.bufferedReader().use { it.readText() })
            c.disconnect()
            when {
                r.optBoolean("naoEntendi") -> { EstadoJarvis.erro(); bip(ToneGenerator.TONE_PROP_NACK, 160) }
                r.optBoolean("silencioso") -> { EstadoJarvis.definir(EstadoJarvis.Estado.OCIOSO); bip(ToneGenerator.TONE_PROP_ACK, 90) }
                r.optBoolean("falarNoCelular") -> falar(r.optString("resposta"), r.optString("persona"), r.optDouble("velocidade", 1.15))
                // padrão: quem responde em voz é o PC. O celular não sabe quando ele termina: estima pelo tamanho.
                else -> {
                    val t = r.optString("resposta").ifEmpty { r.optString("texto") }
                    EstadoJarvis.falandoPor((t.length * 65L).coerceIn(1500L, 12_000L))
                }
            }
        } catch (e: Exception) {
            semPc(textoLocal)
        }
    }

    /**
     * Reconhecimento de fala OFFLINE do Android (createOnDeviceSpeechRecognizer: o áudio não sai do aparelho).
     * Devolve o texto, "" se você não falou nada, ou null se não der para usar (aí vai o caminho antigo).
     */
    private fun ouvirNoAparelho(): String? {
        if (!cfg.reconhecimentoAndroid || !SpeechRecognizer.isOnDeviceRecognitionAvailable(this)) return null
        val fim = CountDownLatch(1)
        var texto: String? = null
        principal.post {
            try {
                val r = reconhecedor ?: SpeechRecognizer.createOnDeviceSpeechRecognizer(this).also { reconhecedor = it }
                r.setRecognitionListener(object : RecognitionListener {
                    override fun onResults(b: Bundle?) {
                        texto = b?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty(); fim.countDown()
                    }
                    override fun onError(erro: Int) {
                        // não ouviu nada = "" (bip de erro); qualquer outro problema = null (usa o Whisper do PC)
                        texto = if (erro == SpeechRecognizer.ERROR_NO_MATCH || erro == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) "" else null
                        Registro.add("escuta", "reconhecimento do Android: erro $erro"); fim.countDown()
                    }
                    override fun onPartialResults(b: Bundle?) {
                        b?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.let { if (it.isNotBlank()) avisar("Ouvindo… \"${it.takeLast(60)}\"") }
                    }
                    override fun onRmsChanged(db: Float) { EstadoJarvis.nivel = ((db + 2f) / 12f).coerceIn(0f, 1f) }
                    override fun onReadyForSpeech(p: Bundle?) {}
                    override fun onBeginningOfSpeech() {}
                    override fun onBufferReceived(b: ByteArray?) {}
                    override fun onEndOfSpeech() { EstadoJarvis.definir(EstadoJarvis.Estado.PENSANDO) }
                    override fun onEvent(t: Int, p: Bundle?) {}
                })
                r.startListening(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, "pt-BR")
                    putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
                    putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                    // um pouco mais de paciência: "Jarvis, anota… [pausa] comprar pão" não pode ser cortado na pausa
                    putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1100L)
                    putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 900L)
                    // Android 13+: puxa o reconhecimento para as palavras do Jarvis ("mude" não vira "Moodle")
                    if (android.os.Build.VERSION.SDK_INT >= 33) putStringArrayListExtra(RecognizerIntent.EXTRA_BIASING_STRINGS, VOCABULARIO)
                })
            } catch (e: Exception) {
                Registro.add("escuta", "reconhecimento do Android indisponível: ${e.message}"); fim.countDown()
            }
        }
        if (!fim.await(15, TimeUnit.SECONDS)) { principal.post { reconhecedor?.cancel() }; return null }
        Log.i("JarvisEscuta", "Android entendeu: '$texto'")
        return texto?.trim()
    }

    /** Texto já transcrito no celular -> PC (porta 7779, /texto) -> resposta falada aqui. */
    private fun tratarTexto(texto: String) {
        avisar("Pensando… \"${texto.take(60)}\"")
        EstadoJarvis.definir(EstadoJarvis.Estado.PENSANDO)
        try {
            val c = URL("http://${cfg.host}:7779/texto").openConnection() as HttpURLConnection
            c.connectTimeout = 3000; c.readTimeout = 120_000
            c.requestMethod = "POST"; c.doOutput = true
            c.setRequestProperty("Authorization", "Bearer ${cfg.token}")
            c.setRequestProperty("Content-Type", "application/json; charset=utf-8")
            c.outputStream.use { it.write(JSONObject().put("texto", texto).toString().toByteArray()) }
            val codigo = c.responseCode
            if (codigo != 200) { EstadoJarvis.erro(); avisar("O PC recusou o pedido (código $codigo)"); bip(ToneGenerator.TONE_PROP_NACK, 160); c.disconnect(); return }
            val r = JSONObject(c.inputStream.bufferedReader().use { it.readText() })
            c.disconnect()
            responder(r)
            // o Jarvis perguntou algo ("O que devo anotar?"): ouve a resposta direto, sem precisar do nome
            if (r.optBoolean("continuar")) {
                bip(ToneGenerator.TONE_PROP_BEEP, 120)
                EstadoJarvis.definir(EstadoJarvis.Estado.OUVINDO)
                val seguinte = ouvirNoAparelho()
                if (!seguinte.isNullOrBlank()) { bip(ToneGenerator.TONE_PROP_ACK, 90); tratarTexto(seguinte) }
                else EstadoJarvis.definir(EstadoJarvis.Estado.OCIOSO)
            }
        } catch (e: Exception) {
            semPc(texto.lowercase())
        }
    }

    private fun responder(r: JSONObject) {
        when {
            r.optBoolean("naoEntendi") -> { EstadoJarvis.erro(); bip(ToneGenerator.TONE_PROP_NACK, 160) }
            r.optBoolean("cancelado") -> EstadoJarvis.definir(EstadoJarvis.Estado.OCIOSO)
            r.optBoolean("silencioso") -> { EstadoJarvis.definir(EstadoJarvis.Estado.OCIOSO); bip(ToneGenerator.TONE_PROP_ACK, 90) }
            r.optBoolean("falarNoCelular") -> falar(r.optString("resposta"), r.optString("persona"), r.optDouble("velocidade", 1.15))
            else -> {
                val t = r.optString("resposta").ifEmpty { r.optString("texto") }
                EstadoJarvis.falandoPor((t.length * 60L).coerceIn(1500L, 12_000L))
            }
        }
    }

    /** PC fora do ar: resolve a LED aqui mesmo e avisa. */
    private fun semPc(texto: String) {
        val led = PonteService.ledAtual ?: ledProprio ?: Led(this, cfg.ledMac) { }.also { ledProprio = it }
        when {
            DESLIGAR.containsMatchIn(texto) -> { EstadoJarvis.definir(EstadoJarvis.Estado.OCIOSO); led.desligar(); bip(ToneGenerator.TONE_PROP_ACK, 90) }
            LIGAR.containsMatchIn(texto) -> { EstadoJarvis.definir(EstadoJarvis.Estado.OCIOSO); led.ligar(); bip(ToneGenerator.TONE_PROP_ACK, 90) }
            else -> falar("O computador parece desligado, senhor. Ligue o PC para eu poder ajudar.")
        }
    }

    /** Fala pelo TTS do Android: um pouco mais rápido; Jarvis com tom mais grave que o Mega Brain. */
    private fun falar(t: String, persona: String = "jarvis", velocidade: Double = 1.15) {
        if (t.isBlank()) { EstadoJarvis.definir(EstadoJarvis.Estado.OCIOSO); return }
        EstadoJarvis.definir(EstadoJarvis.Estado.FALANDO)
        tts?.setSpeechRate(velocidade.toFloat().coerceIn(0.8f, 1.6f))
        tts?.setPitch(if (persona == "megabrain") 1.05f else 0.9f)
        tts?.speak(t.replace(Regex("\\bLEDs?\\b", RegexOption.IGNORE_CASE), "léd"), TextToSpeech.QUEUE_FLUSH, null, "jarvis")
        Thread.sleep(400)
        while (tts?.isSpeaking == true) Thread.sleep(100)   // não ouvir a própria fala
        EstadoJarvis.definir(EstadoJarvis.Estado.OCIOSO)
    }

    private fun bip(tipo: Int, ms: Int) { tom.startTone(tipo, ms); Thread.sleep(ms + 60L) }

    // ---------------- BIPS DO ZEZÉ ----------------
    // Uma conversa toca os bips normais, a seguinte os do Zezé, e assim por diante. Cada conversa usa UM conjunto:
    // ZEZE-INICIO só termina com ZEZE-FINAL, e o bip normal só termina com o bip normal.
    private var proximoZeze = false
    private fun sortearConjunto(): Boolean { val z = proximoZeze; proximoZeze = !proximoZeze; return z }
    /** Som de início. Devolve até quando (elapsedRealtime) o som toca, para o Gemini não "ouvir" o próprio Zezé. */
    private fun bipInicio(zeze: Boolean, esperar: Boolean = false): Long {
        if (!zeze) { bip(ToneGenerator.TONE_PROP_BEEP, 120); return 0L }
        val ms = tocarSom(R.raw.zeze_inicio, esperar)
        return if (esperar) 0L else android.os.SystemClock.elapsedRealtime() + ms
    }
    private fun bipFinal(zeze: Boolean) { if (zeze) tocarSom(R.raw.zeze_final, esperar = true) else bip(ToneGenerator.TONE_PROP_ACK, 90) }
    private fun tocarSom(id: Int, esperar: Boolean): Long = try {
        val mp = MediaPlayer.create(this, id, AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)   // volume de mídia (o de sistema pode estar zerado)
            .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build(), 0)
        val ms = mp.duration.toLong().coerceAtLeast(0)
        mp.setOnCompletionListener { it.release() }
        mp.start()
        if (esperar) Thread.sleep(ms + 80)
        ms
    } catch (e: Exception) { Log.w("JarvisEscuta", "som do Zezé falhou: ${e.message}"); bip(ToneGenerator.TONE_PROP_BEEP, 120); 0L }

    /** Ganho digital com limitador suave: aumenta a voz baixa sem estourar a alta (evita "chiado" e distorção). */
    private fun amplificar(b: ShortArray, g: Float): ShortArray {
        if (g in 0.99f..1.01f) return b
        val limite = 22_000f
        return ShortArray(b.size) {
            val x = b[it] * g
            val a = kotlin.math.abs(x)
            val y = if (a <= limite) x else kotlin.math.sign(x) * (limite + (a - limite) / (1 + (a - limite) / 6_000f))
            y.coerceIn(-32_767f, 32_767f).toInt().toShort()
        }
    }

    private fun rms(b: ShortArray): Double {
        var soma = 0.0; for (x in b) soma += x * x.toDouble()
        return sqrt(soma / maxOf(1, b.size))
    }
    private fun escrever(saida: ByteArrayOutputStream, b: ShortArray) {
        for (x in b) { saida.write(x.toInt() and 0xFF); saida.write((x.toInt() shr 8) and 0xFF) }
    }
}
