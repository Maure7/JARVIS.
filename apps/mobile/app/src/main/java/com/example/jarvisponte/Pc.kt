package com.example.jarvisponte

import org.json.JSONObject
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.URL

/** Conversa com o cérebro no PC (status, desligar) e liga o PC pelo cabo (Wake-on-LAN). */
object Pc {
    /** GET /status. Nulo = PC desligado ou cérebro fechado. Chamar fora da thread principal. */
    fun status(cfg: Config, timeoutMs: Int = 2000, host: String = cfg.host): JSONObject? = try {
        val c = URL("http://$host:${cfg.porta}/status").openConnection() as HttpURLConnection
        c.connectTimeout = timeoutMs; c.readTimeout = timeoutMs
        c.setRequestProperty("Authorization", "Bearer ${cfg.token}")
        val r = if (c.responseCode == 200) JSONObject(c.inputStream.bufferedReader().use { it.readText() }) else null
        c.disconnect(); r
    } catch (_: Exception) { null }

    private const val PORTA_AGENTE = 7780

    /** GET /agente no agente do Windows: o que está rodando (cérebro, voz). Nulo = PC desligado ou agente fechado. */
    fun agente(cfg: Config, timeoutMs: Int = 1500): JSONObject? = try {
        val c = URL("http://${cfg.host}:$PORTA_AGENTE/agente").openConnection() as HttpURLConnection
        c.connectTimeout = timeoutMs; c.readTimeout = timeoutMs
        c.setRequestProperty("Authorization", "Bearer ${cfg.token}")
        val r = if (c.responseCode == 200) JSONObject(c.inputStream.bufferedReader().use { it.readText() }) else null
        c.disconnect(); r
    } catch (_: Exception) { null }
    /** alvo: "cerebro", "voz" ou "tudo". */
    fun ligarServico(cfg: Config, alvo: String) = post(cfg, "/agente/ligar", JSONObject().put("alvo", alvo).toString(), porta = PORTA_AGENTE)
    fun desligarServico(cfg: Config, alvo: String) = post(cfg, "/agente/desligar", JSONObject().put("alvo", alvo).toString(), porta = PORTA_AGENTE)
    fun desligarPeloAgente(cfg: Config) = post(cfg, "/agente/pc", "{\"acao\":\"desligar\",\"confirmado\":true}", mapOf("x-jarvis-confirmar" to "segurou"), PORTA_AGENTE)
    fun cancelarPeloAgente(cfg: Config) = post(cfg, "/agente/pc", "{\"acao\":\"cancelar\"}", porta = PORTA_AGENTE)

    private fun post(cfg: Config, rota: String, corpo: String, extra: Map<String, String> = emptyMap(), porta: Int = cfg.porta, host: String = cfg.host): JSONObject = try {
        val c = URL("http://$host:$porta$rota").openConnection() as HttpURLConnection
        c.connectTimeout = 3000; c.readTimeout = 5000
        c.requestMethod = "POST"; c.doOutput = true
        c.setRequestProperty("Authorization", "Bearer ${cfg.token}")
        c.setRequestProperty("Content-Type", "application/json")
        extra.forEach { (k, v) -> c.setRequestProperty(k, v) }
        c.outputStream.use { it.write(corpo.toByteArray()) }
        val fluxo = if (c.responseCode < 400) c.inputStream else c.errorStream
        val r = JSONObject(fluxo?.bufferedReader()?.use { it.readText() } ?: "{}")
        c.disconnect(); r
    } catch (e: Exception) { JSONObject().put("ok", false).put("motivo", "PC não respondeu") }

    /** Só depois de segurar o botão: o cérebro exige o corpo E o cabeçalho de confirmação. */
    fun desligar(cfg: Config) = post(cfg, "/pc/desligar", "{\"confirmado\":true}", mapOf("x-jarvis-confirmar" to "segurou"))
    fun cancelar(cfg: Config) = post(cfg, "/pc/cancelar", "{}")
    /** Troca o assistente no PC: "jarvis" ou "megabrain" (vale para a próxima conversa). */
    fun persona(cfg: Config, id: String) = post(cfg, "/persona", JSONObject().put("id", id).toString(), host = Destino.host(cfg))

    /** Pacote mágico: 6 x FF + 16 x MAC. */
    fun pacoteMagico(mac: String): ByteArray {
        val partes = mac.split(':', '-')
        require(partes.size == 6) { "MAC inválido" }
        val m = ByteArray(6) { partes[it].toInt(16).toByte() }
        return ByteArray(6) { 0xFF.toByte() } + ByteArray(96) { m[it % 6] }
    }

    /** Liga o PC (precisa do Wake-on-LAN ligado na BIOS e na placa de rede). */
    fun acordar(cfg: Config): Boolean = try {
        val dados = pacoteMagico(cfg.pcMac)
        val partes = cfg.host.split('.')
        val destinos = buildList {
            add("255.255.255.255")
            if (partes.size == 4) add("${partes[0]}.${partes[1]}.${partes[2]}.255") // broadcast da rede de casa
        }
        DatagramSocket().use { s ->
            s.broadcast = true
            repeat(3) { for (d in destinos) for (porta in intArrayOf(9, 7)) s.send(DatagramPacket(dados, dados.size, InetAddress.getByName(d), porta)) }
        }
        true
    } catch (_: Exception) { false }
}
