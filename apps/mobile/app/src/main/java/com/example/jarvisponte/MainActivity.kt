package com.example.jarvisponte

import android.Manifest
import android.app.KeyguardManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.BatteryManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.viewpager2.widget.ViewPager2
import com.example.jarvisponte.EstadoJarvis.Estado
import java.util.Calendar
import kotlin.random.Random

/**
 * Tela fixa do Jarvis (tipo Alexa com tela): carrossel LED ← Display → PC.
 * Proteção contra burn-in: fundo preto, conteúdo que se desloca, brilho por horário e tela "apagada" por software.
 */
class MainActivity : AppCompatActivity() {
    companion object {
        // pedidos vindos do modo desenvolvedor
        @Volatile var pedirWidget = false
        @Volatile var forcarNoite = false
        @Volatile var recarregarClima = false
        private const val VOLTA_DISPLAY_MS = 30_000L
        private const val PULSO_MS = 15_000L
        private const val DESLOCA_MS = 3 * 60_000L
    }

    private lateinit var cfg: Config
    private lateinit var carrossel: ViewPager2
    private lateinit var paginas: Paginas
    private lateinit var widgets: WidgetClima
    private lateinit var noite: View
    private lateinit var relogioNoite: TextView
    private lateinit var pontos: LinearLayout
    private val h = Handler(Looper.getMainLooper())
    private var aberto = false
    private var noiteAtiva = false
    private var ultimoToque = SystemClock.uptimeMillis()
    private val dp by lazy { resources.displayMetrics.density }

    private val permissoes = arrayOf(
        Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT,
        Manifest.permission.POST_NOTIFICATIONS, Manifest.permission.RECORD_AUDIO)
    fun temPermissoes() = permissoes.all { checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }
    fun pedirPermissoes() = requestPermissions(permissoes, 1)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        cfg = Config(this)
        esconderBarras()
        noite = findViewById(R.id.noite); relogioNoite = findViewById(R.id.relogioNoite); pontos = findViewById(R.id.pontos)
        widgets = WidgetClima(this, cfg) { paginas.display?.montarClima() }
        paginas = Paginas(this, cfg, widgets)
        carrossel = findViewById(R.id.carrossel)
        carrossel.adapter = paginas
        carrossel.offscreenPageLimit = 3 // as 4 páginas ficam prontas (são leves)
        carrossel.setCurrentItem(savedInstanceState?.getInt("pagina") ?: Paginas.DISPLAY, false)
        carrossel.registerOnPageChangeCallback(object : ViewPager2.OnPageChangeCallback() {
            override fun onPageSelected(p: Int) { aoTrocarPagina(p) }
        })
        montarPontos()

        noite.setOnClickListener { sairDaNoite() }

        EstadoJarvis.ouvir(aoEstado)
        Surdo.carregar(this); Surdo.ouvir(aoDescanso)
        if (!cfg.configurado()) startActivity(Intent(this, DevActivity::class.java)) // primeira vez
        else iniciarServicos()
    }

    override fun onSaveInstanceState(out: Bundle) { super.onSaveInstanceState(out); out.putInt("pagina", carrossel.currentItem) }

    private fun esconderBarras() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            hide(WindowInsetsCompat.Type.systemBars())
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }
    }

    fun iniciarServicos() {
        if (!cfg.configurado()) return
        if (!temPermissoes()) { pedirPermissoes(); return }
        if (cfg.ativo) { LedCompartilhada.liberar(); PonteService.iniciar(this) }
        if (cfg.escutaAtiva) EscutaService.iniciar(this) // microfone: só pode iniciar com o app aberto
    }
    override fun onRequestPermissionsResult(rc: Int, p: Array<out String>, r: IntArray) {
        super.onRequestPermissionsResult(rc, p, r)
        if (temPermissoes()) iniciarServicos()
    }

    // ---------------------------------------------------------------- ciclo de vida
    override fun onResume() {
        super.onResume()
        aberto = true
        esconderBarras()
        atualizarBloqueioEscuta()
        widgets.iniciar()
        registerReceiver(bateria, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        h.post(pulso); h.postDelayed(desloca, DESLOCA_MS); h.post(vigia)
        if (pedirWidget) { pedirWidget = false; widgets.escolher() }
        if (recarregarClima) { recarregarClima = false; paginas.display?.montarClima() }
        if (forcarNoite) { forcarNoite = false; h.postDelayed({ entrarNaNoite() }, 300) }
        cutucar()
    }
    override fun onPause() {
        aberto = false
        atualizarBloqueioEscuta()
        h.removeCallbacksAndMessages(null)
        runCatching { unregisterReceiver(bateria) }
        widgets.parar()
        super.onPause()
    }
    private val aoDescanso: (Boolean) -> Unit = { sim -> paginas.display?.mostrarDescanso(sim) }
    override fun onDestroy() { EstadoJarvis.parar(aoEstado); Surdo.parar(aoDescanso); super.onDestroy() }

    @Deprecated("API antiga, usada pelos widgets")
    override fun onActivityResult(req: Int, res: Int, data: Intent?) {
        @Suppress("DEPRECATION") super.onActivityResult(req, res, data)
        widgets.aoResultado(req, res == RESULT_OK)
    }

    /** Confirmação do bloqueio do celular (PIN/digital) antes de abrir o modo desenvolvedor. */
    private val confirmarDono = registerForActivityResult(androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult()) {
        if (it.resultCode == RESULT_OK) startActivity(Intent(this, DevActivity::class.java))
        else android.widget.Toast.makeText(this, "Não confirmado", android.widget.Toast.LENGTH_SHORT).show()
    }

    fun abrirDev() {
        val km = getSystemService(KeyguardManager::class.java)
        @Suppress("DEPRECATION")
        val i = if (km.isDeviceSecure) km.createConfirmDeviceCredentialIntent("Modo desenvolvedor", "Confirme que é você") else null
        if (i != null) confirmarDono.launch(i) else startActivity(Intent(this, DevActivity::class.java))
    }

    // ---------------------------------------------------------------- navegação
    override fun dispatchTouchEvent(ev: MotionEvent): Boolean {
        if (ev.actionMasked == MotionEvent.ACTION_DOWN) cutucar()
        return super.dispatchTouchEvent(ev)
    }
    private val voltarDisplay = Runnable { carrossel.setCurrentItem(Paginas.DISPLAY, true) }
    private val esconderPontos = Runnable { pontos.animate().alpha(0f).setDuration(600) }

    private fun cutucar() {
        ultimoToque = SystemClock.uptimeMillis()
        h.removeCallbacks(voltarDisplay)
        if (carrossel.currentItem != Paginas.DISPLAY) h.postDelayed(voltarDisplay, VOLTA_DISPLAY_MS)
        pontos.animate().alpha(1f).setDuration(150)
        h.removeCallbacks(esconderPontos); h.postDelayed(esconderPontos, 3000)
    }

    private fun aoTrocarPagina(p: Int) {
        atualizarBloqueioEscuta()
        for (i in 0 until pontos.childCount) pontos.getChildAt(i).alpha = if (i == p) 1f else 0.3f
        if (p == Paginas.PC) pulsarAgora()
        if (p == Paginas.CONSUMO) atualizarConsumo()
        cutucar()
    }
    /** O Jarvis só atende por voz com o Display na frente (ou com o app fechado). */
    private fun atualizarBloqueioEscuta() {
        EstadoJarvis.escutaBloqueada = aberto && carrossel.currentItem != Paginas.DISPLAY
    }

    private fun atualizarConsumo() {
        if (!cfg.configurado()) return
        Fundo.rede { val u = Consumo.buscar(cfg); runOnUiThread { paginas.consumo?.mostrar(u) } }
    }

    private fun montarPontos() {
        for (i in 0 until paginas.itemCount) pontos.addView(View(this).apply {
            background = getDrawable(R.drawable.bolinha)
            backgroundTintList = android.content.res.ColorStateList.valueOf(0xFF8B93A7.toInt())
            alpha = if (i == carrossel.currentItem) 1f else 0.3f
        }, LinearLayout.LayoutParams((6 * dp).toInt(), (6 * dp).toInt()).apply { setMargins((5 * dp).toInt(), 0, (5 * dp).toInt(), 0) })
    }

    // ---------------------------------------------------------------- estado da conversa
    private val aoEstado: (Estado) -> Unit = { e ->
        paginas.display?.mostrarEstado(e)
        if (e == Estado.OUVINDO || e == Estado.PENSANDO || e == Estado.FALANDO) {
            if (noiteAtiva) sairDaNoite() else cutucar()
        }
    }

    // ---------------------------------------------------------------- status do PC (15 s)
    private val pulso = object : Runnable {
        override fun run() { pulsarAgora(); h.postDelayed(this, PULSO_MS) }
    }
    @Volatile private var pulsando = false
    fun pulsarAgora() {
        if (pulsando || !cfg.configurado()) return
        pulsando = true
        Fundo.rede {
            val st = Pc.status(cfg)
            val ag = Pc.agente(cfg)
            // PC desligado e a cópia reserva no ar: persona e Protocolo Zero vêm dela (a página do PC continua mostrando o PC)
            val sr = if (st == null && Destino.reserva) Pc.status(cfg, host = Destino.RESERVA) else null
            runOnUiThread {
                pulsando = false
                val s = st ?: sr
                if (s != null) {
                    EstadoJarvis.persona = s.optString("personaId", "jarvis")
                    EstadoJarvis.protocoloZero = s.optBoolean("protocoloZero")
                }
                if (st != null) {
                    val mac = st.optString("mac", "")
                    if (mac.matches(Regex("([0-9A-F]{2}:){5}[0-9A-F]{2}")) && mac != cfg.pcMac) cfg.pcMac = mac
                }
                if (s != null) paginas.display?.mostrarPersona(EstadoJarvis.persona, s.optString("vozGemini", "").ifBlank { null })
                paginas.pc?.mostrar(st, ag)
                paginas.led?.bloquear(EstadoJarvis.protocoloZero)
                paginas.display?.mostrarEstado(EstadoJarvis.estado)
            }
        }
    }

    // ---------------------------------------------------------------- burn-in
    private val desloca = object : Runnable {
        override fun run() {
            paginas.display?.conteudo?.animate()
                ?.translationX(Random.nextInt(-8, 9) * dp)?.translationY(Random.nextInt(-8, 9) * dp)?.setDuration(2500)
            h.postDelayed(this, DESLOCA_MS)
        }
    }
    /** A cada 30 s: brilho por horário, entrar no modo noturno, mover o relógio noturno, atualizar o clima. */
    private val vigia = object : Runnable {
        override fun run() {
            aplicarBrilho()
            val parado = SystemClock.uptimeMillis() - ultimoToque
            val ocioso = EstadoJarvis.estado == Estado.OCIOSO || EstadoJarvis.estado == Estado.PARADO
            val limite = if (horaNoturna()) 60_000L else 30 * 60_000L
            if (!noiteAtiva && ocioso && parado > limite) entrarNaNoite()
            if (noiteAtiva) moverRelogioNoite()
            paginas.display?.atualizarClima()
            h.postDelayed(this, 30_000)
        }
    }

    private fun horaNoturna(): Boolean {
        val hora = Calendar.getInstance().get(Calendar.HOUR_OF_DAY)
        val i = cfg.noiteInicio; val f = cfg.noiteFim
        return if (i == f) false else if (i > f) hora >= i || hora < f else hora in i until f
    }

    private fun aplicarBrilho() {
        val b = when { noiteAtiva -> 0.01f; horaNoturna() -> cfg.brilhoNoite / 100f; else -> cfg.brilhoDia / 100f }
        window.attributes = window.attributes.also { it.screenBrightness = b } // só nesta tela; não mexe no brilho do sistema
    }

    private fun entrarNaNoite() {
        noiteAtiva = true
        carrossel.setCurrentItem(Paginas.DISPLAY, false)
        noite.visibility = View.VISIBLE
        paginas.display?.anel?.pausado = true
        moverRelogioNoite(); aplicarBrilho()
    }
    private fun sairDaNoite() {
        noiteAtiva = false
        noite.visibility = View.GONE
        paginas.display?.anel?.pausado = false
        aplicarBrilho(); cutucar()
    }
    private fun moverRelogioNoite() = relogioNoite.post {
        val mx = (noite.width - relogioNoite.width).coerceAtLeast(1)
        val my = (noite.height - relogioNoite.height).coerceAtLeast(1)
        relogioNoite.translationX = Random.nextInt(mx).toFloat()
        relogioNoite.translationY = Random.nextInt(my).toFloat()
    }

    /** Tela sempre ligada só enquanto estiver carregando. */
    private val bateria = object : BroadcastReceiver() {
        override fun onReceive(c: Context, i: Intent) {
            val naTomada = i.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) != 0
            if (naTomada) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
    }
}
