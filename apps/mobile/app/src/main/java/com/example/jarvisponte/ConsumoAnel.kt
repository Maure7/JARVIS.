package com.example.jarvisponte

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.util.AttributeSet
import android.view.View
import android.view.animation.DecelerateInterpolator
import kotlin.math.min

/** Anel de consumo: trilho apagado + arco que enche (animado) até a fração usada, com a % no meio. */
class ConsumoAnel @JvmOverloads constructor(ctx: Context, attrs: AttributeSet? = null) : View(ctx, attrs) {
    private val dp = resources.displayMetrics.density
    private val trilho = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND; color = 0x22FFFFFF }
    private val arco = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND }
    private val brilho = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND }
    private val texto = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFFEEF1F7.toInt(); textAlign = Paint.Align.CENTER }
    private val caixa = RectF()
    private var mostrado = 0f
    private var animador: ValueAnimator? = null
    var cor: Int = 0xFF3DFFE0.toInt()
        set(v) { field = v; invalidate() }
    /** Texto do meio (padrão: a %). */
    var rotulo: String? = null
        set(v) { field = v; invalidate() }

    fun definir(fracao: Float) {
        val alvo = fracao.coerceIn(0f, 1f)
        animador?.cancel()
        animador = ValueAnimator.ofFloat(mostrado, alvo).apply {
            duration = 900; interpolator = DecelerateInterpolator(2f)
            addUpdateListener { mostrado = it.animatedValue as Float; invalidate() }
            start()
        }
    }

    override fun onDraw(c: Canvas) {
        val lado = min(width, height).toFloat()
        val esp = lado * 0.09f
        val r = lado / 2f - esp
        val cx = width / 2f; val cy = height / 2f
        caixa.set(cx - r, cy - r, cx + r, cy + r)
        trilho.strokeWidth = esp
        c.drawArc(caixa, 0f, 360f, false, trilho)
        // passou de 85%: puxa para o vermelho (aviso)
        val corArco = if (mostrado > 0.85f) 0xFFFF3358.toInt() else cor
        brilho.color = corArco; brilho.alpha = 45; brilho.strokeWidth = esp * 2.2f
        arco.color = corArco; arco.strokeWidth = esp
        val graus = 360f * mostrado
        if (graus > 0.5f) { c.drawArc(caixa, -90f, graus, false, brilho); c.drawArc(caixa, -90f, graus, false, arco) }
        texto.textSize = lado * 0.2f
        c.drawText(rotulo ?: "${(mostrado * 100).toInt()}%", cx, cy + texto.textSize * 0.35f, texto)
    }
}
