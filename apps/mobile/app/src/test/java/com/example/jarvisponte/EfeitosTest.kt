package com.example.jarvisponte

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Conta dos efeitos (roda no PC: gradlew testDebugUnitTest). */
class EfeitosTest {
    private fun perto(esperado: IntArray, real: IntArray, folga: Int = 1) =
        assertTrue("${esperado.toList()} ≈ ${real.toList()}", esperado.indices.all { kotlin.math.abs(esperado[it] - real[it]) <= folga })

    @Test fun oklabIdaEVolta() {
        for (c in listOf(intArrayOf(255, 7, 0), intArrayOf(0, 0, 255), intArrayOf(255, 255, 255), intArrayOf(0, 0, 0), intArrayOf(120, 0, 160)))
            perto(c, Efeito.srgb(Efeito.oklab(c)))
    }

    @Test fun pulsoVaiDoFundoAoPico() {
        val p = Efeito.Pulso(intArrayOf(255, 7, 0), 1600, 8)
        val fundo = p.corEm(0); val pico = p.corEm(800)
        assertEquals(20, fundo[0])                 // 8% de 255
        assertArrayEquals(intArrayOf(255, 7, 0), pico)
        assertArrayEquals(p.corEm(100), p.corEm(1700)) // repete a cada período
    }

    @Test fun gradientePassaPelasCoresEVolta() {
        val g = Efeito.Gradiente(listOf(intArrayOf(255, 0, 0), intArrayOf(0, 0, 255)), 1000, 0, false)
        perto(intArrayOf(255, 0, 0), g.corEm(0))
        perto(intArrayOf(0, 0, 255), g.corEm(999), 3)
        perto(intArrayOf(255, 0, 0), g.corEm(2000))
        val meio = g.corEm(500)
        assertTrue("o meio não fica cinza: ${meio.toList()}", meio[0] > 80 && meio[2] > 80 && meio[1] < meio[0])
    }

    @Test fun pausaSeguraACor() {
        val g = Efeito.Gradiente(listOf(intArrayOf(255, 0, 0), intArrayOf(255, 255, 255)), 1000, 500, false)
        assertArrayEquals(intArrayOf(255, 0, 0), g.corEm(400))
    }
}
