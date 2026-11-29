package com.example.jarvisponte

import android.Manifest
import android.annotation.SuppressLint
import android.appwidget.AppWidgetHost
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.os.PowerManager
import android.os.SystemClock
import android.provider.Settings
import android.widget.EditText
import android.widget.SeekBar
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.example.jarvisponte.EstadoJarvis.Estado
import com.google.android.material.button.MaterialButton
import kotlin.math.abs
import kotlin.math.sin

/** Modo desenvolvedor: conexão, serviços, LED, clima, tela e testes. Protegido pelo bloqueio do celular. */
class DevActivity : AppCompatActivity() {
    private lateinit var cfg: Config
    private val permissoes = arrayOf(
        Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT,
        Manifest.permission.POST_NOTIFICATIONS, Manifest.permission.RECORD_AUDIO)
    private fun temPermissoes() = permissoes.all { checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }

    private fun <T : android.view.View> v(id: Int): T = findViewById(id)
    private fun botao(id: Int, f: () -> Unit) = v<MaterialButton>(id).setOnClickListener { f() }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_dev)
        findViewById<android.view.View>(R.id.devAjuda).setOnClickListener { Ajuda.mostrar(this, "dev") }
        ViewCompat.setOnApplyWindowInsetsListener(v(R.id.raizDev)) { x, ins ->
            val b = ins.getInsets(WindowInsetsCompat.Type.systemBars()); x.setPadding(b.left, b.top, b.right, b.bottom); ins
        }
        cfg = Config(this)
        val token = v<EditText>(R.id.token); val host = v<EditText>(R.id.host); val pcMac = v<EditText>(R.id.pcMac)
        val mac = v<EditText>(R.id.mac); val cidade = v<EditText>(R.id.cidade); val lat = v<EditText>(R.id.lat); val lon = v<EditText>(R.id.lon)
        val ni = v<EditText>(R.id.noiteInicio); val nf = v<EditText>(R.id.noiteFim)
        val bd = v<SeekBar>(R.id.brilhoDia); val bn = v<SeekBar>(R.id.brilhoNoite)
        token.setText(cfg.token); host.setText(cfg.host); pcMac.setText(cfg.pcMac); mac.setText(cfg.ledMac)
        cidade.setText(cfg.cidade); lat.setText(cfg.lat); lon.setText(cfg.lon)
        ni.setText(cfg.noiteInicio.toString()); nf.setText(cfg.noiteFim.toString())
        bd.progress = cfg.brilhoDia; bn.progress = cfg.brilhoNoite
        fun rotulosBrilho() {
            v<TextView>(R.id.rotuloBrilhoDia).text = "Brilho de dia: ${bd.progress}%"
            v<TextView>(R.id.rotuloBrilhoNoite).text = "Brilho de noite: ${bn.progress}%"
        }
        rotulosBrilho()
        val ouvinte = object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(s: SeekBar?, p: Int, u: Boolean) = rotulosBrilho()
            override fun onStartTrackingTouch(s: SeekBar?) {}
            override fun onStopTrackingTouch(s: SeekBar?) { cfg.brilhoDia = bd.progress; cfg.brilhoNoite = bn.progress }
        }
        bd.setOnSeekBarChangeListener(ouvinte); bn.setOnSeekBarChangeListener(ouvinte)

        fun salvar(): Boolean {
            if (token.text.length < 32) { Toast.makeText(this, "Cole o token completo (64 caracteres)", Toast.LENGTH_LONG).show(); return false }
            if (mac.text.toString().uppercase() != cfg.ledMac) LedCompartilhada.liberar()
            if (lat.text.toString() != cfg.lat || lon.text.toString() != cfg.lon) {
                getSharedPreferences("clima", MODE_PRIVATE).edit().clear().apply(); MainActivity.recarregarClima = true
            }
            cfg.token = token.text.toString(); cfg.host = host.text.toString(); cfg.pcMac = pcMac.text.toString()
            cfg.ledMac = mac.text.toString(); cfg.cidade = cidade.text.toString(); cfg.lat = lat.text.toString(); cfg.lon = lon.text.toString()
            ni.text.toString().toIntOrNull()?.let { cfg.noiteInicio = it }; nf.text.toString().toIntOrNull()?.let { cfg.noiteFim = it }
            return true
        }

        botao(R.id.devVoltar) { finish() }
        botao(R.id.salvar) { if (salvar()) Toast.makeText(this, "Salvo", Toast.LENGTH_SHORT).show() }
        botao(R.id.testarPc) {
            if (!salvar()) return@botao
            val r = v<TextView>(R.id.resultadoPc); r.text = "Testando…"
            Thread {
                val t0 = SystemClock.uptimeMillis(); val st = Pc.status(cfg, 3000); val ms = SystemClock.uptimeMillis() - t0
                runOnUiThread {
                    r.text = if (st == null) "Sem resposta de ${cfg.host}:${cfg.porta} (PC desligado, IP errado ou token recusado)"
                    else "OK em $ms ms · ${st.optString("persona")} · Protocolo Zero: ${if (st.optBoolean("protocoloZero")) "sim" else "não"} · MAC: ${st.optString("mac", "?")}"
                    st?.optString("mac")?.takeIf { it.length == 17 }?.let { cfg.pcMac = it; pcMac.setText(it) }
                }
            }.start()
        }

        // serviços
        val status = v<TextView>(R.id.status); val statusEscuta = v<TextView>(R.id.statusEscuta); val statusLed = v<TextView>(R.id.statusLed)
        status.text = PonteService.status; statusEscuta.text = EscutaService.status; statusLed.text = LedCompartilhada.ultimoStatus
        PonteService.aoMudarStatus = { s -> runOnUiThread { status.text = s } }
        EscutaService.aoMudarStatus = { s -> runOnUiThread { statusEscuta.text = s } }
        botao(R.id.iniciar) {
            if (!salvar()) return@botao
            if (!temPermissoes()) { requestPermissions(permissoes, 1); return@botao }
            LedCompartilhada.liberar() // a ponte assume a fita
            cfg.ativo = true; PonteService.iniciar(this)
        }
        botao(R.id.parar) { cfg.ativo = false; PonteService.parar(this) }
        botao(R.id.iniciarEscuta) {
            if (!salvar()) return@botao
            if (!temPermissoes()) { requestPermissions(permissoes, 1); return@botao }
            cfg.escutaAtiva = true; EscutaService.iniciar(this)
        }
        botao(R.id.pararEscuta) { cfg.escutaAtiva = false; EscutaService.parar(this) }
        botao(R.id.bateria) { pedirBateria() }

        // Sensibilidade da ativação (vale ao reiniciar a escuta: Parar -> Iniciar)
        val rotuloGanho = v<TextView>(R.id.rotuloGanho)
        fun mostrarGanho(g: Int) { rotuloGanho.text = "Sensibilidade do \"Jarvis\": $g de 8 (${g / 2f}x)  ·  reinicie a escuta para aplicar" }
        v<android.widget.SeekBar>(R.id.ganhoEscuta).apply {
            progress = cfg.ganhoEscuta; mostrarGanho(cfg.ganhoEscuta)
            setOnSeekBarChangeListener(object : android.widget.SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(s: android.widget.SeekBar?, p: Int, u: Boolean) { cfg.ganhoEscuta = p; mostrarGanho(p) }
                override fun onStartTrackingTouch(s: android.widget.SeekBar?) {}
                override fun onStopTrackingTouch(s: android.widget.SeekBar?) {}
            })
        }
        v<com.google.android.material.materialswitch.MaterialSwitch>(R.id.fonteMicLonge).apply {
            isChecked = cfg.fonteMicLonge
            setOnCheckedChangeListener { _, ligado -> cfg.fonteMicLonge = ligado }
        }
        // Gemini Live: com ele desligado (ou fora do ar) vale o caminho antigo abaixo
        v<com.google.android.material.materialswitch.MaterialSwitch>(R.id.usarGemini).apply {
            isChecked = cfg.usarGemini
            setOnCheckedChangeListener { _, ligado -> cfg.usarGemini = ligado }
        }
        // reconhecimento de fala do Android, no aparelho (o áudio não sai do celular)
        val chaveReconhecimento = v<com.google.android.material.materialswitch.MaterialSwitch>(R.id.reconhecimentoAndroid)
        val statusReconhecimento = v<TextView>(R.id.statusReconhecimento)
        chaveReconhecimento.isChecked = cfg.reconhecimentoAndroid
        statusReconhecimento.text = if (android.speech.SpeechRecognizer.isOnDeviceRecognitionAvailable(this))
            "Reconhecimento no aparelho: disponível." else "Reconhecimento no aparelho: indisponível (usa o Whisper do PC)."
        chaveReconhecimento.setOnCheckedChangeListener { _, ligado -> cfg.reconhecimentoAndroid = ligado }

        // LED
        fun led(f: (Led) -> Unit) {
            if (!temPermissoes()) { requestPermissions(permissoes, 1); return }
            if (mac.text.toString().uppercase() != cfg.ledMac) { cfg.ledMac = mac.text.toString(); LedCompartilhada.liberar() }
            LedCompartilhada.aoMudar = { s -> runOnUiThread { statusLed.text = s } }
            f(LedCompartilhada.obter(this))
        }
        botao(R.id.testeLigar) { led { it.ligar() } }
        botao(R.id.testeDesligar) { led { it.desligar() } }
        botao(R.id.corVermelho) { led { it.cor(255, 0, 0) } }
        botao(R.id.corVerde) { led { it.cor(0, 255, 0) } }
        botao(R.id.corAzul) { led { it.cor(0, 0, 255) } }

        // clima
        val statusClima = v<TextView>(R.id.statusClima)
        statusClima.text = if (cfg.widgetClima >= 0) "Usando o widget de outro app (os dados são desse app)." else "Usando Open-Meteo (só as coordenadas acima saem do celular)."
        botao(R.id.escolherWidget) { MainActivity.pedirWidget = true; finish() }
        botao(R.id.climaProprioBtn) {
            if (cfg.widgetClima >= 0) runCatching { AppWidgetHost(applicationContext, WidgetClima.ID_HOST).deleteAppWidgetId(cfg.widgetClima) }
            cfg.widgetClima = -1; MainActivity.recarregarClima = true
            statusClima.text = "Usando Open-Meteo (só as coordenadas acima saem do celular)."
        }

        // tela
        botao(R.id.testarNoite) { salvar(); MainActivity.forcarNoite = true; finish() }

        // testes do anel: fecha esta tela para você ver o anel no Display
        fun anel(e: Estado) {
            val antes = EstadoJarvis.estado.takeIf { it == Estado.OCIOSO || it == Estado.PARADO } ?: Estado.OCIOSO
            if (e == Estado.ERRO) EstadoJarvis.erro() else EstadoJarvis.definir(e)
            if (e == Estado.OUVINDO) Thread {
                val t0 = SystemClock.uptimeMillis()
                while (SystemClock.uptimeMillis() - t0 < 3000 && EstadoJarvis.estado == Estado.OUVINDO) {
                    val t = (SystemClock.uptimeMillis() - t0) / 1000.0
                    EstadoJarvis.nivel = abs(sin(t * 5) * sin(t * 1.7)).toFloat(); Thread.sleep(60)
                }
            }.start()
            if (e != Estado.ERRO) android.os.Handler(android.os.Looper.getMainLooper()).postDelayed({ if (EstadoJarvis.estado == e) EstadoJarvis.definir(antes) }, 3000)
            finish()
        }
        botao(R.id.tOuvindo) { anel(Estado.OUVINDO) }
        botao(R.id.tPensando) { anel(Estado.PENSANDO) }
        botao(R.id.tFalando) { anel(Estado.FALANDO) }
        botao(R.id.tErro) { anel(Estado.ERRO) }
        botao(R.id.tWol) {
            if (!salvar()) return@botao
            if (cfg.pcMac.isBlank()) { Toast.makeText(this, "Preencha o MAC do PC", Toast.LENGTH_SHORT).show(); return@botao }
            Thread { val ok = Pc.acordar(cfg); Registro.add("teste", if (ok) "Wake-on-LAN enviado para ${cfg.pcMac}" else "falha ao enviar Wake-on-LAN") }.start()
        }

        val registro = v<TextView>(R.id.registro)
        registro.text = Registro.texto()
        Registro.aoMudar = { runOnUiThread { registro.text = Registro.texto() } }
    }

    @SuppressLint("BatteryLife")
    private fun pedirBateria() {
        val pm = getSystemService(POWER_SERVICE) as PowerManager
        if (pm.isIgnoringBatteryOptimizations(packageName)) { Toast.makeText(this, "Já está liberado ✔", Toast.LENGTH_SHORT).show(); return }
        startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:$packageName")))
    }

    override fun onDestroy() {
        PonteService.aoMudarStatus = null; EscutaService.aoMudarStatus = null; Registro.aoMudar = null
        super.onDestroy()
    }
}
