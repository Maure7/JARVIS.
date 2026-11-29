package com.example.jarvisponte

import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.content.res.ColorStateList
import android.os.VibrationEffect
import android.os.Vibrator
import android.view.LayoutInflater
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.GridLayout
import android.widget.SeekBar
import android.widget.TextView
import android.widget.Toast
import androidx.recyclerview.widget.RecyclerView
import com.example.jarvisponte.EstadoJarvis.Estado
import com.google.android.material.button.MaterialButton
import com.google.android.material.progressindicator.LinearProgressIndicator
import org.json.JSONObject

/** As 3 páginas do carrossel, como Views simples (sem Fragments: mais leve no A15). */
class Paginas(private val act: MainActivity, private val cfg: Config, private val widgets: WidgetClima) :
    RecyclerView.Adapter<Paginas.VH>() {
    companion object { const val LED = 0; const val DISPLAY = 1; const val PC = 2; const val CONSUMO = 3 }
    class VH(v: View) : RecyclerView.ViewHolder(v)

    var display: PaginaDisplay? = null; private set
    var led: PaginaLed? = null; private set
    var pc: PaginaPc? = null; private set
    var consumo: PaginaConsumo? = null; private set

    override fun getItemCount() = 4
    override fun getItemViewType(position: Int) = position
    override fun onCreateViewHolder(parent: ViewGroup, tipo: Int): VH {
        val layout = when (tipo) { LED -> R.layout.pagina_led; PC -> R.layout.pagina_pc; CONSUMO -> R.layout.pagina_consumo; else -> R.layout.pagina_display }
        val v = LayoutInflater.from(parent.context).inflate(layout, parent, false)
        when (tipo) {
            LED -> led = PaginaLed(v, act)
            PC -> pc = PaginaPc(v, act, cfg)
            CONSUMO -> consumo = PaginaConsumo(v)
            else -> display = PaginaDisplay(v, act, cfg, widgets)
        }
        // cada página ganha o "?" (FAQ da tela) no canto
        val moldura = FrameLayout(parent.context).apply {
            layoutParams = ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
            addView(v)
            addView(Ajuda.botao(act, when (tipo) { LED -> "led"; PC -> "pc"; CONSUMO -> "consumo"; else -> "display" }))
        }
        return VH(moldura)
    }
    override fun onBindViewHolder(holder: VH, position: Int) {}
}

// ---------------------------------------------------------------- Display
class PaginaDisplay(v: View, private val act: MainActivity, private val cfg: Config, private val widgets: WidgetClima) {
    val anel: AnelView = v.findViewById(R.id.anel)
    val conteudo: View = v.findViewById(R.id.conteudo)
    private val rotulo: TextView = v.findViewById(R.id.rotuloEstado)
    private val caixa: FrameLayout = v.findViewById(R.id.caixaClima)
    private val proprio: View = v.findViewById(R.id.climaProprio)
    private val simbolo: TextView = v.findViewById(R.id.climaSimbolo)
    private val temp: TextView = v.findViewById(R.id.climaTemp)
    private val texto: TextView = v.findViewById(R.id.climaTexto)
    private val cidade: TextView = v.findViewById(R.id.cidade)
    private val chave: com.google.android.material.materialswitch.MaterialSwitch = v.findViewById(R.id.switchPersona)
    private val rotuloJarvis: TextView = v.findViewById(R.id.rotuloJarvis)
    private val rotuloMega: TextView = v.findViewById(R.id.rotuloMega)
    private val voz: TextView = v.findViewById(R.id.vozAtual)
    private val descanso: MaterialButton = v.findViewById(R.id.modoDescanso)
    @Volatile private var buscando = false
    private var mudandoPeloCodigo = false

    init {
        caixa.setOnLongClickListener { widgets.escolher(); true }
        v.findViewById<View>(R.id.dev).setOnClickListener { act.abrirDev() }
        mostrarPersona(EstadoJarvis.persona, null)
        // tocar no nome também troca (alvo maior que o interruptor)
        rotuloJarvis.setOnClickListener { if (chave.isEnabled) chave.isChecked = false }
        rotuloMega.setOnClickListener { if (chave.isEnabled) chave.isChecked = true }
        chave.setOnCheckedChangeListener { _, ligado -> if (!mudandoPeloCodigo) trocarPersona(if (ligado) "megabrain" else "jarvis") }
        // Modo descanso: liga e desliga sem senha (a senha é só para desligar falando)
        descanso.setOnClickListener { Surdo.definir(act, !Surdo.ativo) }
        mostrarDescanso(Surdo.ativo)
        montarClima()
        mostrarEstado(EstadoJarvis.estado)
    }

    /** Mostra quem atende agora (vem do /status do PC a cada 15 s ou logo depois da troca). */
    fun mostrarPersona(id: String, vozGemini: String?) {
        val mega = id == "megabrain"
        mudandoPeloCodigo = true; chave.isChecked = mega; mudandoPeloCodigo = false
        rotuloJarvis.alpha = if (mega) 0.45f else 1f
        rotuloMega.alpha = if (mega) 1f else 0.45f
        voz.text = when {
            !cfg.usarGemini -> "voz do Android"
            vozGemini.isNullOrBlank() -> ""
            else -> "voz $vozGemini"
        }
    }

    private fun trocarPersona(alvo: String) {
        chave.isEnabled = false
        Fundo.rede {
            val r = Pc.persona(cfg, alvo)
            val ok = r.optString("persona") == alvo || r.optString("texto").contains("Eu já sou")
            act.runOnUiThread {
                chave.isEnabled = true
                if (ok) { EstadoJarvis.persona = alvo; mostrarPersona(alvo, null); act.pulsarAgora() }
                else {
                    mostrarPersona(EstadoJarvis.persona, null)
                    android.widget.Toast.makeText(act, r.optString("motivo", r.optString("erro", "O PC não trocou o assistente")), android.widget.Toast.LENGTH_SHORT).show()
                }
            }
        }
    }

    fun mostrarDescanso(sim: Boolean) {
        descanso.text = if (sim) "Sair do modo descanso" else "Modo descanso"
        descanso.alpha = if (sim) 1f else 0.6f
        anel.alpha = if (sim) 0.25f else 1f
        mostrarEstado(EstadoJarvis.estado)
    }

    fun mostrarEstado(e: Estado) {
        rotulo.text = when {
            Surdo.ativo -> "Modo descanso"
            e == Estado.OUVINDO -> "Ouvindo…"
            e == Estado.PENSANDO -> "Pensando…"
            e == Estado.ERRO -> "Não deu certo"
            EstadoJarvis.protocoloZero && e != Estado.FALANDO -> "Protocolo Zero"
            e == Estado.PARADO -> "Escuta desligada"
            else -> ""
        }
    }

    /** Widget de outro app (se escolhido) ou o clima próprio. */
    fun montarClima() {
        val vista = widgets.criarVista()
        caixa.removeAllViews()
        if (vista != null) {
            val dp = act.resources.displayMetrics.density
            caixa.addView(vista, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, (120 * dp).toInt()))
        } else {
            caixa.addView(proprio)
            cidade.text = cfg.cidade
            mostrarClima(Clima.emCache(act))
            atualizarClima()
        }
    }

    fun atualizarClima() {
        if (cfg.widgetClima >= 0 || buscando || !Clima.precisaAtualizar(act)) return
        buscando = true
        Fundo.rede {
            val c = Clima.buscar(act, cfg)
            act.runOnUiThread { buscando = false; if (c != null) mostrarClima(c) }
        }
    }

    private fun mostrarClima(c: Clima.Agora?) {
        if (c == null) { temp.text = "—"; texto.text = "Sem dados do clima"; return }
        simbolo.text = Clima.simbolo(c.codigo, c.dia)
        temp.text = "${c.temp}°"
        texto.text = "${Clima.descricao(c.codigo)} · ${c.min}° / ${c.max}°"
    }
}

// ---------------------------------------------------------------- LED
class PaginaLed(v: View, private val act: MainActivity) {
    private val status: TextView = v.findViewById(R.id.ledStatus)
    private val aviso: TextView = v.findViewById(R.id.ledBloqueio)
    private val ligar: MaterialButton = v.findViewById(R.id.ledLigar)
    private val desligar: MaterialButton = v.findViewById(R.id.ledDesligar)
    private val brilho: SeekBar = v.findViewById(R.id.ledBrilho)
    private val grade: GridLayout = v.findViewById(R.id.cores)
    private val faixaEfeitos: android.widget.LinearLayout = v.findViewById(R.id.efeitos)
    private val botoesCor = mutableListOf<View>()
    private var ultimaCor = intArrayOf(255, 7, 0)
    // Os mesmos gradientes do cérebro (led-efeitos.mjs). Pulso usa a última cor tocada.
    private val efeitos: List<Pair<String, () -> Efeito>> = listOf(
        "Pulso" to { Efeito.Pulso(ultimaCor.copyOf(), 1600, 8) },
        "Pôr do sol" to { Efeito.Gradiente(listOf(intArrayOf(255, 60, 0), intArrayOf(255, 0, 70), intArrayOf(120, 0, 160)), 3000, 0, false) },
        "Oceano" to { Efeito.Gradiente(listOf(intArrayOf(0, 40, 255), intArrayOf(0, 200, 220), intArrayOf(0, 255, 140)), 3000, 0, false) },
        "Aurora" to { Efeito.Gradiente(listOf(intArrayOf(0, 255, 120), intArrayOf(0, 160, 255), intArrayOf(170, 0, 255)), 3000, 0, false) },
        "Fogo" to { Efeito.Gradiente(listOf(intArrayOf(255, 0, 0), intArrayOf(255, 70, 0), intArrayOf(255, 140, 0)), 1500, 0, true) },
        "Colorado" to { Efeito.Gradiente(listOf(intArrayOf(255, 0, 0), intArrayOf(255, 255, 255)), 2500, 600, false) },
        "Arco-íris" to { Efeito.Nativo(0x00, 4) },
    )
    private val botoesEfeito = mutableListOf<View>()
    private val cores = listOf(
        intArrayOf(255, 255, 255), intArrayOf(255, 170, 90), intArrayOf(255, 0, 0), intArrayOf(255, 0, 140),
        intArrayOf(150, 0, 255), intArrayOf(0, 60, 255), intArrayOf(0, 200, 255), intArrayOf(0, 255, 60))

    init {
        val dp = act.resources.displayMetrics.density
        for (c in cores) {
            val b = View(act).apply {
                background = act.getDrawable(R.drawable.bolinha)
                backgroundTintList = ColorStateList.valueOf(android.graphics.Color.rgb(c[0], c[1], c[2]))
                contentDescription = "Cor"
                setOnClickListener { ultimaCor = c; usar { it.cor(c[0], c[1], c[2], brilho.progress) } }
            }
            grade.addView(b, GridLayout.LayoutParams().apply {
                width = (52 * dp).toInt(); height = (52 * dp).toInt()
                setMargins((10 * dp).toInt(), (10 * dp).toInt(), (10 * dp).toInt(), (10 * dp).toInt())
            })
            botoesCor += b
        }
        montarEfeitos(dp)
        ligar.setOnClickListener { usar { it.ligar() } }
        desligar.setOnClickListener { usar { it.desligar() } }
        brilho.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(s: SeekBar?, p: Int, deUsuario: Boolean) {}
            override fun onStartTrackingTouch(s: SeekBar?) {}
            override fun onStopTrackingTouch(s: SeekBar?) { usar { it.brilho(brilho.progress) } }
        })
        LedCompartilhada.aoMudar = { s -> act.runOnUiThread { status.text = s.removePrefix("LED: ") } }
        status.text = LedCompartilhada.ultimoStatus.removePrefix("LED: ").ifEmpty { "Toque para controlar a fita" }
    }

    /** Pílulas com a prévia do gradiente; a última ("Parar") deixa a cor fixa. */
    private fun montarEfeitos(dp: Float) {
        fun pilula(nome: String, cores: IntArray, aoTocar: () -> Unit) = TextView(act).apply {
            text = nome; textSize = 13f; setTextColor(0xFFEEF1F7.toInt())
            setPadding((16 * dp).toInt(), (10 * dp).toInt(), (16 * dp).toInt(), (10 * dp).toInt())
            background = android.graphics.drawable.GradientDrawable(android.graphics.drawable.GradientDrawable.Orientation.LEFT_RIGHT,
                cores.map { (it and 0x00FFFFFF) or 0x66000000 }.toIntArray()).apply {
                cornerRadius = 40 * dp; setStroke((1 * dp).toInt(), 0x33FFFFFF)
            }
            isClickable = true; isFocusable = true
            setOnClickListener { v -> v.animate().scaleX(0.94f).scaleY(0.94f).setDuration(70).withEndAction { v.animate().scaleX(1f).scaleY(1f).setDuration(120) }; aoTocar() }
        }
        fun rgb(c: IntArray) = android.graphics.Color.rgb(c[0], c[1], c[2])
        for ((nome, criar) in efeitos) {
            val e = criar()
            val cores = when (e) {
                is Efeito.Gradiente -> e.cores.map(::rgb).toIntArray()
                is Efeito.Pulso -> intArrayOf(0xFF000000.toInt(), rgb(e.cor), 0xFF000000.toInt())
                else -> intArrayOf(0xFFFF0000.toInt(), 0xFF00FF00.toInt(), 0xFF0000FF.toInt())
            }
            val b = pilula(nome, cores) { usar { it.efeito(criar(), brilho = brilho.progress) } }
            faixaEfeitos.addView(b, android.widget.LinearLayout.LayoutParams(-2, -2).apply { marginEnd = (8 * dp).toInt() })
            botoesEfeito += b
        }
        val parar = pilula("Parar", intArrayOf(0xFF2A2F3A.toInt(), 0xFF2A2F3A.toInt())) { usar { it.pararEfeito() } }
        faixaEfeitos.addView(parar); botoesEfeito += parar
    }

    private fun usar(acao: (Led) -> Unit) {
        if (EstadoJarvis.protocoloZero) return
        if (!act.temPermissoes()) { act.pedirPermissoes(); return }
        val led = LedCompartilhada.obter(act)
        Fundo.led { acao(led) } // fora da tela: o toque responde na hora, mesmo se a fita estiver reconectando
    }

    fun bloquear(sim: Boolean) {
        aviso.visibility = if (sim) View.VISIBLE else View.GONE
        (botoesCor + botoesEfeito + listOf(ligar, desligar, brilho)).forEach { it.isEnabled = !sim; it.alpha = if (sim) 0.3f else 1f }
    }
}

// ---------------------------------------------------------------- PC
class PaginaPc(v: View, private val act: MainActivity, private val cfg: Config) {
    private val status: TextView = v.findViewById(R.id.pcStatus)
    private val ligar: MaterialButton = v.findViewById(R.id.pcLigar)
    private val desligar: MaterialButton = v.findViewById(R.id.pcDesligar)
    private val progresso: LinearProgressIndicator = v.findViewById(R.id.pcProgresso)
    private val cancelar: MaterialButton = v.findViewById(R.id.pcCancelar)
    private val swJarvis: com.google.android.material.materialswitch.MaterialSwitch = v.findViewById(R.id.swJarvis)
    private val swVoz: com.google.android.material.materialswitch.MaterialSwitch = v.findViewById(R.id.swVoz)
    private val avisoAgente: TextView = v.findViewById(R.id.pcAgente)
    private var segurando: ValueAnimator? = null
    private var ligado = false
    private var cerebroNoAr = false
    private var agenteNoAr = false
    private var mudandoPeloCodigo = false

    init {
        ligar.setOnClickListener {
            if (cfg.pcMac.isBlank()) {
                Toast.makeText(act, "Ainda não sei o MAC do PC. Abra o Jarvis no PC uma vez com o celular conectado (ou preencha no modo desenvolvedor).", Toast.LENGTH_LONG).show()
                return@setOnClickListener
            }
            status.text = "Enviando sinal…"
            Thread {
                val ok = Pc.acordar(cfg)
                act.runOnUiThread { status.text = if (ok) "Sinal enviado. O PC deve ligar em alguns segundos." else "Não consegui enviar o sinal (Wi-Fi?)" }
                Thread.sleep(20_000); act.pulsarAgora()
            }.start()
        }
        desligar.setOnTouchListener(::aoSegurar)
        swJarvis.setOnCheckedChangeListener { _, sim -> if (!mudandoPeloCodigo) servico("cerebro", sim) }
        swVoz.setOnCheckedChangeListener { _, sim -> if (!mudandoPeloCodigo) servico("voz", sim) }
        cancelar.setOnClickListener {
            Thread { val r = if (cerebroNoAr) Pc.cancelar(cfg) else Pc.cancelarPeloAgente(cfg); act.runOnUiThread {
                status.text = if (r.optBoolean("ok")) "Desligamento cancelado." else r.optString("motivo", "Não consegui cancelar")
                act.pulsarAgora() } }.start()
        }
        mostrar(null, primeiraVez = true)
    }

    /** Liga ou desliga o cérebro ou a voz pelo agente do Windows. */
    private fun servico(alvo: String, ligar: Boolean) {
        swJarvis.isEnabled = false; swVoz.isEnabled = false
        status.text = if (ligar) (if (alvo == "voz") "Ligando a voz…" else "Ligando o JARVIS…") else "Desligando…"
        Fundo.rede {
            val r = if (ligar) Pc.ligarServico(cfg, alvo) else Pc.desligarServico(cfg, alvo)
            act.runOnUiThread {
                if (!r.optBoolean("ok")) Toast.makeText(act, r.optString("motivo", "O agente não respondeu"), Toast.LENGTH_SHORT).show()
                act.pulsarAgora()
            }
            // o cérebro leva alguns segundos (às vezes compila o painel): confere de novo depois
            if (ligar && alvo == "cerebro") { Thread.sleep(8_000); act.runOnUiThread { act.pulsarAgora() } }
        }
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun aoSegurar(v: View, e: MotionEvent): Boolean {
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                if (!ligado) return true
                v.isPressed = true
                progresso.progress = 0; progresso.visibility = View.VISIBLE
                segurando = ValueAnimator.ofInt(0, 100).setDuration(2000).apply {
                    addUpdateListener { progresso.progress = it.animatedValue as Int }
                    addListener(object : android.animation.AnimatorListenerAdapter() {
                        var cancelado = false
                        override fun onAnimationCancel(a: android.animation.Animator) { cancelado = true }
                        override fun onAnimationEnd(a: android.animation.Animator) { if (!cancelado) disparar() }
                    })
                    start()
                }
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                v.isPressed = false
                segurando?.cancel(); segurando = null
                progresso.visibility = View.INVISIBLE
            }
        }
        return true
    }

    private fun disparar() {
        progresso.visibility = View.INVISIBLE
        act.getSystemService(Vibrator::class.java)?.vibrate(VibrationEffect.createOneShot(60, VibrationEffect.DEFAULT_AMPLITUDE))
        status.text = "Pedindo ao PC…"
        Thread {
            val r = if (cerebroNoAr) Pc.desligar(cfg) else Pc.desligarPeloAgente(cfg)
            act.runOnUiThread {
                status.text = if (r.optBoolean("ok")) "Desligando em ${r.optInt("emSegundos", 60)} s." else r.optString("motivo", "O PC recusou")
                if (r.optBoolean("ok")) cancelar.visibility = View.VISIBLE
                act.pulsarAgora()
            }
        }.start()
    }

    fun mostrar(st: JSONObject?, ag: JSONObject? = null, primeiraVez: Boolean = false) {
        cerebroNoAr = st != null; agenteNoAr = ag != null
        ligado = st != null || ag != null
        val em = st?.optInt("desligandoEm", 0) ?: 0
        if (!primeiraVez || ligado) status.text = when {
            !ligado -> "Desligado"
            em > 0 -> "Desligando em $em s"
            st != null -> "Ligado · ${st.optString("persona", "Jarvis")}"
            else -> "PC ligado · JARVIS desligado"
        }
        if (primeiraVez && !ligado) status.text = "Verificando…"
        // interruptores: só com o agente no ar (ele é quem abre e fecha os programas no PC)
        mudandoPeloCodigo = true
        swJarvis.isChecked = st != null || ag?.optJSONObject("cerebro")?.optBoolean("rodando") == true
        swVoz.isChecked = ag?.optJSONObject("voz")?.optBoolean("rodando") == true
        mudandoPeloCodigo = false
        swJarvis.isEnabled = agenteNoAr; swVoz.isEnabled = agenteNoAr
        swJarvis.alpha = if (agenteNoAr) 1f else 0.4f; swVoz.alpha = swJarvis.alpha
        avisoAgente.text = when {
            !ligado && Destino.reserva -> "PC desligado: o JARVIS está rodando no celular (modo reserva). \"Ligar\" acorda o PC pelo cabo."
            !ligado -> "Com o PC desligado: \"Ligar\" acorda o PC pelo cabo de rede e o JARVIS sobe sozinho."
            !agenteNoAr -> "Agente fechado no PC: rode scripts\\windows\\instalar-atalhos.bat uma vez."
            else -> ""
        }
        cancelar.visibility = if (em > 0) View.VISIBLE else View.GONE
        desligar.isEnabled = ligado && em == 0; desligar.alpha = if (desligar.isEnabled) 1f else 0.35f
        ligar.isEnabled = !ligado; ligar.alpha = if (ligado) 0.35f else 1f
    }
}
