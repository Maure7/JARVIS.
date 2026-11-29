package com.example.jarvisponte

import android.annotation.SuppressLint
import android.bluetooth.*
import android.content.Context
import android.os.Build
import android.os.SystemClock
import android.util.Log
import java.util.UUID
import java.util.concurrent.atomic.AtomicInteger
import kotlin.concurrent.thread

/**
 * Fita BJ_LED (app MohuanLED). Protocolo descoberto em 23/11 (docs/protocolo-led.md):
 * serviço 0xEEA0, característica 0xEE01, escrita sem resposta.
 *   ligar     69 96 02 01 01
 *   desligar  69 96 02 01 00
 *   cor       69 96 05 02 RR GG BB MM   (MM = maior dos três; capturado em 24/11: vermelho 7f 00 00 7f)
 *   brilho    = a mesma cor com os três canais escalados (não existe comando separado)
 *   efeito    69 96 03 03 ID VV        (efeito de fábrica 0x00-0x15, velocidade 01 rápido … 0A lento)
 * Canais observados de 0x00 a 0x8C.
 *
 * Efeitos por software (pulso e gradientes com qualquer cor): uma linha de execução manda ~25 quadros/s,
 * só quando a cor muda de verdade. Qualquer ordem manual (cor, ligar, desligar) encerra o efeito.
 * Efeito "temporário" (o sinal de atenção #FF0700): ao terminar, a fita volta ao que estava antes.
 */
@SuppressLint("MissingPermission") // permissões pedidas na tela principal antes de iniciar
class Led(private val ctx: Context, private val mac: String, private val avisarTela: (String) -> Unit) {
    // tudo o que acontece com a fita também vai para o Logcat (tag JarvisLed), para diagnóstico
    private fun aoMudar(s: String) { Log.i("JarvisLed", s); avisarTela(s) }
    private val servico = UUID.fromString("0000eea0-0000-1000-8000-00805f9b34fb")
    private val carac = UUID.fromString("0000ee01-0000-1000-8000-00805f9b34fb")
    private var gatt: BluetoothGatt? = null
    @Volatile private var pronto = false
    private var falhas = 0
    /** A fita está conectada e pronta para receber comandos? */
    val conectada: Boolean get() = pronto
    private val reconectar = android.os.Handler(android.os.Looper.getMainLooper())
    // comandos que chegaram antes de conectar ("liga a luz e deixa azul": os dois, na ordem)
    private val pendentes = ArrayDeque<ByteArray>()

    private fun bytes(vararg v: Int) = ByteArray(v.size) { v[it].toByte() }

    // Estado atual (para o brilho manter a cor e a cor manter o brilho)
    private var rgb = intArrayOf(255, 255, 255)
    private var brilhoPct = 60
    private val MAX = 0x8C

    // A fita apagada ignora a cor: se a última ordem foi "desligar" (ou não sabemos), liga antes de mudar a cor
    @Volatile private var ligada: Boolean? = null
    // A fita pode ter sido apagada pelo controle remoto dela: se faz tempo que não mandamos "ligar", manda de novo
    // antes da cor (custa 60 ms e acaba com o "defini a cor e ela não foi").
    @Volatile private var ultimoLigar = 0L
    private fun precisaLigar() = ligada != true || SystemClock.elapsedRealtime() - ultimoLigar > 5_000
    fun ligar() { soltarEfeito(); ligarInterno() }
    fun desligar() { soltarEfeito(); ligada = false; enviar(bytes(0x69, 0x96, 0x02, 0x01, 0x00)) }
    fun brilho(porcento: Int) {
        brilhoPct = porcento.coerceIn(1, 100)
        if (efeitoAtual?.corEm(0) != null) return   // efeito por software: os próximos quadros já saem no brilho novo
        soltarEfeito(); aplicarCor()
    }
    fun cor(r: Int, g: Int, b: Int, porcento: Int = brilhoPct) {
        soltarEfeito()
        rgb = intArrayOf(r.coerceIn(0, 255), g.coerceIn(0, 255), b.coerceIn(0, 255))
        brilhoPct = porcento.coerceIn(1, 100)
        aplicarCor()
    }
    private fun ligarInterno() { ligada = true; ultimoLigar = SystemClock.elapsedRealtime(); enviar(bytes(0x69, 0x96, 0x02, 0x01, 0x01)) }

    private fun canais(c0: IntArray, pct: Int): ByteArray {
        val c = c0.map { (it * MAX * pct / (255 * 100)).coerceIn(0, MAX) }
        return bytes(0x69, 0x96, 0x05, 0x02, c[0], c[1], c[2], maxOf(c[0], c[1], c[2], 1))
    }
    private fun aplicarCor() {
        if (precisaLigar()) { ligarInterno(); Thread.sleep(60) } // sem resposta da fita: um respiro entre os dois comandos
        enviar(canais(rgb, brilhoPct))
    }

    // ================= EFEITOS =================
    @Volatile private var efeitoAtual: Efeito? = null
    private var temporario = false
    private var efeitoAntes: Efeito? = null
    private var ligadaAntes: Boolean? = null
    private val geracao = AtomicInteger()      // mudou = a animação em curso para
    private val QUADRO_MS = 40L

    /** Começa um efeito. temporario = sinal de atenção: guarda o estado de agora para restaurar() depois. */
    @Synchronized
    fun efeito(e: Efeito, temporario: Boolean = false, brilho: Int? = null) {
        if (brilho != null && !temporario) brilhoPct = brilho.coerceIn(1, 100)
        if (temporario && !this.temporario) { efeitoAntes = efeitoAtual; ligadaAntes = ligada; this.temporario = true }
        if (!temporario) { this.temporario = false; efeitoAntes = null }
        iniciar(e)
    }
    /** Fim do sinal: volta ao efeito que rodava antes, ou à cor fixa, ou apagada. */
    @Synchronized
    fun restaurar() {
        if (!temporario) return
        temporario = false
        val antes = efeitoAntes; efeitoAntes = null
        when {
            antes != null -> iniciar(antes)
            ligadaAntes == false -> desligar()
            else -> { soltarEfeito(); aplicarCor() }
        }
        aoMudar("LED: sinal encerrado")
    }
    /** Para o efeito e deixa a cor fixa atual. */
    fun pararEfeito() { soltarEfeito(); aplicarCor() }

    private fun soltarEfeito() { geracao.incrementAndGet(); efeitoAtual = null; temporario = false; efeitoAntes = null }

    private fun iniciar(e: Efeito) {
        val minha = geracao.incrementAndGet()
        efeitoAtual = e
        if (precisaLigar()) { ligarInterno(); Thread.sleep(60) }
        if (e is Efeito.Nativo) { enviar(bytes(0x69, 0x96, 0x03, 0x03, e.id, e.velocidade)); aoMudar("LED: efeito de fábrica ${e.id}"); return }
        aoMudar("LED: efeito ${e.javaClass.simpleName.lowercase()}")
        val sinal = temporario
        thread(name = "JarvisLedEfeito", isDaemon = true) {
            val t0 = SystemClock.elapsedRealtime()
            var anterior: ByteArray? = null
            while (geracao.get() == minha) {
                // trava de segurança: o PC sumiu e o "fim" do sinal nunca chegou? em 11 min volta sozinho ao que era
                if (sinal && SystemClock.elapsedRealtime() - t0 > 11 * 60_000L) { restaurar(); break }
                val c = e.corEm(SystemClock.elapsedRealtime() - t0) ?: break
                // o sinal de atenção precisa ser visto: no mínimo 70% de brilho
                val cmd = canais(c, if (sinal) maxOf(brilhoPct, 70) else brilhoPct)
                if ((anterior == null || !cmd.contentEquals(anterior)) && quadro(cmd, minha)) anterior = cmd
                Thread.sleep(QUADRO_MS)
            }
        }
    }

    /** Um quadro da animação: sem fila e sem log (25 por segundo encheriam o Logcat). Falhou? o próximo quadro tenta. */
    @Synchronized
    private fun quadro(cmd: ByteArray, minha: Int): Boolean {
        if (geracao.get() != minha) return false
        val g = gatt ?: return false.also { conectar() }
        if (!pronto) return false
        val c = g.getService(servico)?.getCharacteristic(carac) ?: return false
        val tipo = BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE
        return if (Build.VERSION.SDK_INT >= 33) g.writeCharacteristic(c, cmd, tipo) == BluetoothStatusCodes.SUCCESS
        else { escreverAntigo(g, c, cmd, tipo) ; true }
    }

    @Synchronized
    private fun enviar(cmd: ByteArray) {
        val g = gatt
        if (g == null || !pronto) {
            pendentes.addLast(cmd); while (pendentes.size > 4) pendentes.removeFirst()
            conectar(); return
        }
        Log.i("JarvisLed", "enviando ${cmd.joinToString(" ") { "%02X".format(it) }}")
        escrever(g, cmd)
    }

    /**
     * Escreve um comando na fita. O Android RECUSA a escrita se a anterior ainda está saindo ("ocupado") e antes
     * o comando sumia em silêncio: era a cor que "não ia" logo depois de um efeito. Agora tenta até 6 vezes.
     */
    private fun escrever(g: BluetoothGatt, cmd: ByteArray): Boolean {
        val c = g.getService(servico)?.getCharacteristic(carac)
        if (c == null) { aoMudar("LED: característica não encontrada"); return false }
        val tipo = BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE
        for (tentativa in 1..6) {
            val ok = if (Build.VERSION.SDK_INT >= 33) g.writeCharacteristic(c, cmd, tipo) == BluetoothStatusCodes.SUCCESS
                     else escreverAntigo(g, c, cmd, tipo)
            if (ok) { if (tentativa > 1) Log.i("JarvisLed", "escrita aceita na tentativa $tentativa"); return true }
            Thread.sleep(25L * tentativa)
        }
        aoMudar("LED: a fita não aceitou o comando (Bluetooth ocupado)")
        return false
    }

    @Suppress("DEPRECATION")
    private fun escreverAntigo(g: BluetoothGatt, c: BluetoothGattCharacteristic, cmd: ByteArray, tipo: Int): Boolean {
        c.writeType = tipo; c.value = cmd; return g.writeCharacteristic(c)
    }

    @Synchronized
    fun conectar() {
        if (gatt != null) return
        val adaptador = (ctx.getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager).adapter
        if (adaptador == null || !adaptador.isEnabled) { aoMudar("LED: Bluetooth desligado"); return }
        aoMudar("LED: conectando…")
        gatt = adaptador.getRemoteDevice(mac).connectGatt(ctx, true, retorno, BluetoothDevice.TRANSPORT_LE)
    }

    fun fechar() { geracao.incrementAndGet(); reconectar.removeCallbacksAndMessages(null); pronto = false; gatt?.close(); gatt = null }

    private val retorno = object : BluetoothGattCallback() {
        override fun onConnectionStateChange(g: BluetoothGatt, status: Int, novo: Int) {
            if (novo == BluetoothProfile.STATE_CONNECTED) { falhas = 0; g.discoverServices(); return }
            pronto = false
            if (status == BluetoothGatt.GATT_SUCCESS) { aoMudar("LED: desconectada (reconectando)"); return } // o Android reconecta sozinho
            // Erro (133, Bluetooth reiniciado, fita fora de alcance): a conexão antiga morre. Fecha e tenta de novo,
            // esperando cada vez mais (3 s, 6 s … até 60 s) para não brigar com o Bluetooth.
            falhas++
            val espera = (3_000L * (1 shl minOf(falhas - 1, 4))).coerceAtMost(60_000L)
            aoMudar("LED: sem conexão (erro $status). Tentando em ${espera / 1000} s")
            synchronized(this@Led) { if (gatt === g) { g.close(); gatt = null } }
            reconectar.removeCallbacksAndMessages(null)
            reconectar.postDelayed({ conectar() }, espera)
        }
        override fun onServicesDiscovered(g: BluetoothGatt, status: Int) {
            pronto = status == BluetoothGatt.GATT_SUCCESS
            aoMudar(if (pronto) "LED: conectada" else "LED: erro ao ler serviços ($status)")
            // a fita perdeu o efeito de software durante a queda? o próximo quadro já volta sozinho (o motor continua rodando)
            // um intervalo curto entre escritas: o Bluetooth do Android recusa escritas coladas ("ocupado")
            synchronized(this@Led) { while (pronto && pendentes.isNotEmpty()) { escrever(g, pendentes.removeFirst()); if (pendentes.isNotEmpty()) Thread.sleep(80) } }
        }
    }

    init { Log.i("JarvisLed", "LED $mac") }
}
