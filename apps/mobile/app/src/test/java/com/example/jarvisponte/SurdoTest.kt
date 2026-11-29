package com.example.jarvisponte

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SurdoTest {
    @Test fun fraseDeSaidaComSenha() {
        assertTrue(Surdo.ehFraseDeSaida("abracadabra desativar protocolo surdo", "abracadabra"))
        assertTrue(Surdo.ehPedidoDeSaida("desativar protocolo surdo"))                            // depois: só a senha
        assertTrue(Surdo.temSenha("abracadabra", "abracadabra"))
        assertTrue(Surdo.temSenha("abraca dabra", "abracadabra"))                                  // reconhecimento separou
        assertTrue(Surdo.temSenha("abrakadabra", "abracadabra"))                                   // 1 letra errada
    }
    @Test fun semSenhaOuSemPedidoNaoSai() {
        assertFalse(Surdo.ehFraseDeSaida("desativar protocolo surdo", "abracadabra"))
        assertFalse(Surdo.ehFraseDeSaida("abracadabra protocolo surdo", "abracadabra"))
        assertFalse(Surdo.ehFraseDeSaida("jarvis liga a luz", "abracadabra"))
        assertFalse(Surdo.temSenha("vou pro mercado", "abracadabra"))
    }
}
