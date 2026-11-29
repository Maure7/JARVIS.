package com.example.jarvisponte

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.os.SystemClock
import android.util.AttributeSet
import android.view.View
import com.example.jarvisponte.EstadoJarvis.Estado
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin

/**
 * O "anel" do Jarvis: cinza respirando quando espera; acende na cor da persona e reage à voz.
 * Desenho em Canvas puro, sem bibliotecas. ~10 fps parado, ~30 fps em conversa, 0 quando pausado.
 */
class AnelView @JvmOverloads constructor(ctx: Context, attrs: AttributeSet? = null) : View(ctx, attrs) {
    companion object {
        const val CINZA = 0xFF5A6172.toInt()
        const val VERMELHO = 0xFFFF3358.toInt()
        const val ZERO = 0xFF8B1A2B.toInt()
        // Mega Brain: roxo realeza forte · Jarvis: ciano clarinho, puxado para o verde, bem saturado
        fun corDaPersona(p: String) = if (p == "megabrain") 0xFF7B2CFF.toInt() else 0xFF3DFFE0.toInt()
    }

    private val dp = resources.displayMetrics.density
    private val tinta = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND }
    private val caminho = Path()
    private val arco = RectF()
    private var corAtual = CINZA
    private var corDe = CINZA
    private var corPara = CINZA
    private var trocaEm = 0L
    private var nivelSuave = 0f
    /** Modo noturno: para de desenhar (economiza bateria e não marca a tela). */
    var pausado = false
        set(v) { field = v; if (!v) invalidate() }

    private fun alvo(): Int = when {
        EstadoJarvis.estado == Estado.ERRO -> VERMELHO
        EstadoJarvis.protocoloZero && EstadoJarvis.estado in setOf(Estado.OCIOSO, Estado.PARADO) -> ZERO
        EstadoJarvis.estado in setOf(Estado.OCIOSO, Estado.PARADO) -> CINZA
        else -> corDaPersona(EstadoJarvis.persona)
    }

    private fun misturar(a: Int, b: Int, t: Float): Int {
        fun c(x: Int, s: Int) = (x shr s) and 0xFF
        fun l(s: Int) = (c(a, s) + (c(b, s) - c(a, s)) * t).toInt()
        return (0xFF shl 24) or (l(16) shl 16) or (l(8) shl 8) or l(0)
    }

    override fun onDraw(canvas: Canvas) {
        if (pausado) return
        val agora = SystemClock.uptimeMillis()
        val a = alvo()
        if (a != corPara) { corDe = corAtual; corPara = a; trocaEm = agora }
        val t = ((agora - trocaEm) / 250f).coerceIn(0f, 1f)
        corAtual = misturar(corDe, corPara, t)

        val cx = width / 2f; val cy = height / 2f
        val base = min(width, height) * 0.36f
        val estado = EstadoJarvis.estado
        tinta.color = corAtual

        when {
            estado == Estado.OUVINDO -> {
                nivelSuave = nivelSuave * 0.7f + EstadoJarvis.nivel * 0.3f
                val n = nivelSuave
                // brilho atrás
                tinta.alpha = 50; tinta.strokeWidth = (10 + 26 * n) * dp
                canvas.drawCircle(cx, cy, base * (1 + 0.1f * n), tinta)
                // anel ondulado que gira e cresce com a voz
                caminho.reset()
                val giro = agora / 900.0
                val amp = base * (0.015f + 0.07f * n)
                for (i in 0..96) {
                    val ang = 2 * PI * i / 96
                    val r = base * (1 + 0.1f * n) + amp * sin(6 * ang + giro * 2).toFloat() + amp * 0.5f * sin(3 * ang - giro * 3).toFloat()
                    val x = cx + r * cos(ang).toFloat(); val y = cy + r * sin(ang).toFloat()
                    if (i == 0) caminho.moveTo(x, y) else caminho.lineTo(x, y)
                }
                tinta.alpha = 255; tinta.strokeWidth = (3 + 5 * n) * dp
                canvas.drawPath(caminho, tinta)
            }
            estado == Estado.PENSANDO -> {
                tinta.alpha = 70; tinta.strokeWidth = 2 * dp
                canvas.drawCircle(cx, cy, base, tinta)
                arco.set(cx - base, cy - base, cx + base, cy + base)
                val inicio = (agora % 1200) / 1200f * 360f
                tinta.alpha = 255; tinta.strokeWidth = 4 * dp
                canvas.drawArc(arco, inicio, 80f, false, tinta)
                tinta.alpha = 120
                canvas.drawArc(arco, inicio + 180f, 30f, false, tinta)
            }
            estado == Estado.FALANDO -> {
                tinta.alpha = 255; tinta.strokeWidth = 3 * dp
                val pulso = 1 + 0.03f * sin(agora / 120.0).toFloat()
                canvas.drawCircle(cx, cy, base * pulso, tinta)
                tinta.strokeWidth = 2 * dp
                for (i in 0 until 3) {
                    val f = ((agora / 1400f) + i / 3f) % 1f
                    tinta.alpha = ((1 - f) * 150).toInt()
                    canvas.drawCircle(cx, cy, base * (1 + 0.45f * f), tinta)
                }
            }
            else -> { // OCIOSO / PARADO / ERRO / Protocolo Zero
                val respira = if (estado == Estado.ERRO || EstadoJarvis.protocoloZero) 1f
                    else 0.5f + 0.5f * sin(2 * PI * (agora % 6000) / 6000.0).toFloat()
                val opac = if (estado == Estado.PARADO && !EstadoJarvis.protocoloZero) 0.18f else 0.30f + 0.15f * respira
                tinta.alpha = ((if (estado == Estado.ERRO) 1f else opac) * 255).toInt()
                tinta.strokeWidth = (if (estado == Estado.ERRO) 4 else 2) * dp
                canvas.drawCircle(cx, cy, base, tinta)
            }
        }
        val ativo = estado in setOf(Estado.OUVINDO, Estado.PENSANDO, Estado.FALANDO) || t < 1f
        postInvalidateDelayed(if (ativo) 33L else 100L)
    }
}
