package com.example.jarvisponte

import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.PI
import kotlin.math.cbrt
import kotlin.math.cos
import kotlin.math.pow

/**
 * Receitas de efeito da fita. A fita só mostra UMA cor por vez (não é endereçável), então:
 *  - Nativo: efeitos de fábrica da fita (69 96 03 03 ID VV): ela anima sozinha, zero tráfego Bluetooth.
 *  - Pulso e Gradiente: animados pelo celular (~25 quadros/s), com QUALQUER cor. É isso que
 *    o app oficial não deixa: pulsar em #FF0700, gradiente de 2 a 8 cores escolhidas, velocidade livre.
 * As cores misturam em OKLab (espaço "perceptual"): a passagem vermelho → azul não fica cinza no meio.
 */
sealed class Efeito {
    /** cor de 0 a 255 para o instante t (ms desde o início); null = efeito de fábrica */
    open fun corEm(t: Long): IntArray? = null

    data class Pulso(val cor: IntArray, val periodo: Int, val minimo: Int) : Efeito() {
        override fun corEm(t: Long): IntArray {
            val fase = (t % periodo).toDouble() / periodo
            val onda = ((1 - cos(2 * PI * fase)) / 2).pow(1.6)         // sobe e desce macio, um respiro no fundo
            val k = minimo / 100.0 + (1 - minimo / 100.0) * onda
            return IntArray(3) { (cor[it] * k).toInt() }
        }
    }

    data class Gradiente(val cores: List<IntArray>, val transicao: Int, val pausa: Int, val vaivem: Boolean) : Efeito() {
        private val passos: List<IntArray> = if (vaivem) cores + cores.subList(1, cores.size - 1).reversed() else cores
        private val lab = passos.map { oklab(it) }
        override fun corEm(t: Long): IntArray {
            val trecho = transicao + pausa
            val i = ((t / trecho) % passos.size).toInt()
            val dentro = t % trecho
            if (dentro < pausa) return passos[i]
            var p = (dentro - pausa).toDouble() / transicao
            p = p * p * (3 - 2 * p)                                       // suaviza o começo e o fim
            val a = lab[i]; val b = lab[(i + 1) % lab.size]
            return srgb(DoubleArray(3) { a[it] + (b[it] - a[it]) * p })
        }
    }

    data class Nativo(val id: Int, val velocidade: Int) : Efeito()

    companion object {
        private fun cor(a: JSONArray?): IntArray? =
            if (a == null || a.length() != 3) null else IntArray(3) { a.optInt(it).coerceIn(0, 255) }

        /** Receita vinda do PC (já validada lá; aqui validamos de novo: o celular não confia cegamente) */
        fun deJson(o: JSONObject?): Efeito? = when (o?.optString("tipo")) {
            "pulso" -> cor(o.optJSONArray("cor"))?.let { Pulso(it, o.optInt("periodo", 1600).coerceIn(400, 10_000), o.optInt("minimo", 8).coerceIn(0, 90)) }
            "gradiente" -> {
                val a = o.optJSONArray("cores")
                val lista = (0 until minOf(a?.length() ?: 0, 8)).mapNotNull { cor(a?.optJSONArray(it)) }
                if (lista.size < 2) null else Gradiente(lista, o.optInt("transicao", 3000).coerceIn(300, 30_000),
                    o.optInt("pausa", 0).coerceIn(0, 30_000), o.optBoolean("vaivem"))
            }
            "nativo" -> Nativo(o.optInt("id", 0).coerceIn(0, 0x15), o.optInt("velocidade", 4).coerceIn(1, 10))
            else -> null
        }

        // --- sRGB <-> OKLab (Björn Ottosson) ---
        private fun lin(c: Int): Double { val v = c / 255.0; return if (v <= 0.04045) v / 12.92 else ((v + 0.055) / 1.055).pow(2.4) }
        private fun gam(v: Double): Int { val c = if (v <= 0.0031308) 12.92 * v else 1.055 * v.pow(1 / 2.4) - 0.055; return Math.round(c * 255).toInt().coerceIn(0, 255) }
        fun oklab(c: IntArray): DoubleArray {
            val r = lin(c[0]); val g = lin(c[1]); val b = lin(c[2])
            val l = cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
            val m = cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
            val s = cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
            return doubleArrayOf(0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
                1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
                0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s)
        }
        fun srgb(lab: DoubleArray): IntArray {
            val l = (lab[0] + 0.3963377774 * lab[1] + 0.2158037573 * lab[2]).pow(3)
            val m = (lab[0] - 0.1055613458 * lab[1] - 0.0638541728 * lab[2]).pow(3)
            val s = (lab[0] - 0.0894841775 * lab[1] - 1.2914855480 * lab[2]).pow(3)
            return intArrayOf(gam(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
                gam(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
                gam(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s))
        }
    }
}
