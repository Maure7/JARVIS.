package com.example.jarvisponte

import android.app.*
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.wifi.WifiManager
import android.os.IBinder
import android.os.PowerManager
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.*

/**
 * Serviço que fica ligado (inclusive com a tela apagada):
 * 1) encontra o cérebro no PC (último IP conhecido; se falhar, pergunta "JARVIS?" na rede de casa)
 * 2) escuta os eventos do cérebro (só os da casa: LED)
 * 3) executa na fita por Bluetooth
 */
class PonteService : Service() {
    companion object {
        @Volatile var status = "parado"
        @Volatile var ledAtual: Led? = null   // a escuta usa a mesma conexão da fita
        var aoMudarStatus: ((String) -> Unit)? = null
        private const val CANAL = "ponte"
        fun iniciar(ctx: Context) = ctx.startForegroundService(Intent(ctx, PonteService::class.java))
        fun parar(ctx: Context) = ctx.stopService(Intent(ctx, PonteService::class.java))
    }

    private lateinit var cfg: Config
    private var led: Led? = null
    @Volatile private var rodando = false
    private var conexao: HttpURLConnection? = null
    // número da última ordem da LED recebida: ao reconectar, o PC manda de volta o que se perdeu no caminho
    // (um número por cérebro: o do PC e o da cópia reserva no celular contam separado)
    private val seqPorHost = java.util.concurrent.ConcurrentHashMap<String, Long>()
    private var trava: PowerManager.WakeLock? = null
    private var travaWifi: WifiManager.WifiLock? = null

    // A notificação mostra só a conexão com o PC (a da LED vai para a página da luz), e só quando o texto muda
    private var textoNotificacao = ""
    private fun avisar(s: String) {
        if (s.startsWith("LED:")) {
            Registro.add("led", s)
            LedCompartilhada.ultimoStatus = s; LedCompartilhada.aoMudar?.invoke(s)
            return
        }
        status = s
        aoMudarStatus?.invoke(s)
        Registro.add("ponte", s)
        if (s != textoNotificacao) { textoNotificacao = s; getSystemService(NotificationManager::class.java).notify(1, notificacao(s)) }
    }

    private fun notificacao(texto: String): Notification {
        val abrir = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        return Notification.Builder(this, CANAL)
            .setContentTitle("Jarvis Ponte").setContentText(texto)
            .setSmallIcon(android.R.drawable.stat_sys_data_bluetooth)
            .setOngoing(true).setContentIntent(abrir).build()
    }

    override fun onCreate() {
        super.onCreate()
        cfg = Config(this)
        getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(CANAL, "Ponte com o Jarvis", NotificationManager.IMPORTANCE_LOW))
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        startForeground(1, notificacao("Iniciando…"), ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE)
        if (!rodando) {
            rodando = true
            trava = (getSystemService(POWER_SERVICE) as PowerManager)
                .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "jarvis:ponte").apply { acquire() }
            @Suppress("DEPRECATION")
            travaWifi = (applicationContext.getSystemService(WIFI_SERVICE) as WifiManager)
                .createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "jarvis:wifi").apply { acquire() }
            led = Led(this, cfg.ledMac) { avisar(it) }.also { it.conectar(); ledAtual = it }
            Reserva.garantir(this, forcar = true) // cópia do cérebro no Termux, pronta para quando o PC desligar
            Thread(::laco, "ponte").start()
            // consumo das IAs: confere a cada minuto se a janela do Claude zerou (notificação)
            Thread({ while (rodando) { try { Consumo.conferirAviso(this, cfg, Consumo.buscar(cfg)) } catch (_: Exception) {}; Thread.sleep(60_000) } }, "consumo").start()
        }
        return START_STICKY // o Android reinicia o serviço se precisar matá-lo
    }

    override fun onDestroy() {
        rodando = false
        conexao?.disconnect()
        led?.fechar(); ledAtual = null
        trava?.let { if (it.isHeld) it.release() }
        travaWifi?.let { if (it.isHeld) it.release() }
        avisar("parado")
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    // ---------------- laço principal ----------------
    private fun laco() {
        var espera = 2_000L
        while (rodando) {
            try {
                val host = acharCerebro() ?: throw Exception("cérebro não encontrado na rede")
                avisar(if (Destino.reserva) "Modo reserva: JARVIS rodando no celular (PC desligado)" else "Conectado ao PC ($host)")
                espera = 2_000L
                if (Destino.reserva) vigiarVoltaDoPc()
                escutar(host)
            } catch (e: Exception) {
                if (!rodando) break
                avisar("Sem PC: ${e.message ?: "erro"}. Tentando de novo…")
                Thread.sleep(espera)
                espera = (espera * 2).coerceAtMost(30_000L)
            }
        }
    }

    private fun testar(host: String): Boolean = try {
        val c = URL("http://$host:${cfg.porta}/status").openConnection() as HttpURLConnection
        c.connectTimeout = 3000; c.readTimeout = 3000
        c.setRequestProperty("Authorization", "Bearer ${cfg.token}")
        val ok = c.responseCode == 200
        c.disconnect(); ok
    } catch (_: Exception) { false }

    /** PC primeiro; se ele estiver fora, a cópia reserva que roda neste celular (Termux). */
    private fun acharCerebro(): String? {
        val pc = acharPc()
        if (pc != null) { Destino.reserva = false; return pc }
        if (testar(Destino.RESERVA)) { Destino.reserva = true; return Destino.RESERVA }
        Destino.reserva = false
        Reserva.garantir(this) // nem PC nem reserva: tenta ligar a reserva (no máximo a cada 2 min)
        return null
    }

    /** No modo reserva: confere o PC a cada 30 s; voltou, derruba a conexão e o laço reconecta nele. */
    private fun vigiarVoltaDoPc() = Thread({
        while (rodando && Destino.reserva) {
            Thread.sleep(30_000)
            if (testar(cfg.host)) { Registro.add("ponte", "PC voltou: saindo do modo reserva"); conexao?.disconnect(); break }
        }
    }, "vigia-pc").start()

    /** Último IP conhecido; se falhar, pergunta "JARVIS?" para a rede de casa (UDP). */
    private fun acharPc(): String? {
        if (testar(cfg.host)) return cfg.host
        avisar("Procurando o PC na rede…")
        DatagramSocket().use { s ->
            s.broadcast = true; s.soTimeout = 3000
            val msg = "JARVIS?".toByteArray()
            s.send(DatagramPacket(msg, msg.size, InetAddress.getByName("255.255.255.255"), cfg.portaDescoberta))
            val buf = ByteArray(256)
            val resp = DatagramPacket(buf, buf.size)
            return try {
                s.receive(resp)
                val json = JSONObject(String(resp.data, 0, resp.length))
                val ip = resp.address.hostAddress
                if (json.optBoolean("jarvis") && ip != null && testar(ip)) { cfg.host = ip; ip } else null
            } catch (_: SocketTimeoutException) { null }
        }
    }

    /** Fica ouvindo os eventos do cérebro (Server-Sent Events). */
    private fun escutar(host: String) {
        val c = URL("http://$host:${cfg.porta}/eventos" + (seqPorHost[host]?.let { "?seq=$it" } ?: "")).openConnection() as HttpURLConnection
        conexao = c
        c.connectTimeout = 5000
        c.readTimeout = 40_000 // o cérebro manda um "ping" a cada 15 s: 40 s em silêncio = conexão morta, reconecta
        c.setRequestProperty("Authorization", "Bearer ${cfg.token}")
        if (c.responseCode == 401) throw Exception("token recusado (confira o token)")
        BufferedReader(InputStreamReader(c.inputStream)).use { r ->
            while (rodando) {
                val linha = r.readLine() ?: throw Exception("conexão encerrada")
                if (!linha.startsWith("data: ")) continue
                val ev = JSONObject(linha.removePrefix("data: "))
                if (ev.optString("tipo") == "led") {
                    if (ev.has("seq")) seqPorHost[host] = ev.optLong("seq")
                    if (ev.optBoolean("replay")) Registro.add("led", "repondo ordem perdida: ${ev.optString("acao")}")
                    executarLed(ev)
                }
            }
        }
    }

    /** Conta ao PC que a fita não respondeu (aparece no histórico do painel). */
    private fun relatar(acao: String, motivo: String) {
        Registro.add("led", "$acao: $motivo")
        try {
            val c = URL("http://${Destino.host(cfg)}:${cfg.porta}/led/relato").openConnection() as HttpURLConnection
            c.requestMethod = "POST"; c.doOutput = true; c.connectTimeout = 3000; c.readTimeout = 3000
            c.setRequestProperty("Authorization", "Bearer ${cfg.token}")
            c.setRequestProperty("Content-Type", "application/json")
            c.outputStream.use { it.write(JSONObject().put("acao", acao).put("motivo", motivo).toString().toByteArray()) }
            c.responseCode; c.disconnect()
        } catch (_: Exception) { /* PC fora: fica só no registro do celular */ }
    }

    private fun executarLed(ev: JSONObject) {
        android.util.Log.i("JarvisLed", "evento do PC: $ev (fita ${if (led == null) "SEM conexão criada" else "ok"})")
        val l = led ?: return
        when (ev.optString("acao")) {
            "ligar" -> l.ligar()
            "desligar" -> l.desligar()
            "brilho" -> l.brilho(ev.optInt("valor", 60))
            "cor" -> l.cor(ev.optInt("r"), ev.optInt("g"), ev.optInt("b"), ev.optInt("brilho", 60))
            // efeitos: pulso e gradiente (animados aqui) ou de fábrica; "temporario" = sinal de atenção do PC
            "efeito" -> Efeito.deJson(ev.optJSONObject("efeito"))?.let { e ->
                // fita apagada? efeito() liga antes. Sinal de atenção que não chega na fita vai para o log do PC.
                l.efeito(e, ev.optBoolean("temporario"), if (ev.has("brilho")) ev.optInt("brilho", 60) else null)
                if (ev.optBoolean("temporario")) Thread {
                    Thread.sleep(8_000)
                    if (!l.conectada) relatar("sinal de atenção", "fita não respondeu (sem energia, longe ou Bluetooth desligado)")
                }.start()
            }
            "restaurar" -> l.restaurar()
            "parar" -> l.pararEfeito()
        }
    }
}
