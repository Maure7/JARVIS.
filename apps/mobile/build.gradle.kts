// Top-level build file where you can add configuration options common to all sub-projects/modules.
plugins {
    alias(libs.plugins.android.application) apply false
}
// Atalhos para rodar os testes do Jarvis (cérebro) por clique: painel Gradle > JarvisPonte > Tasks > jarvis.
// Não fazem parte do build do app.
val raizJarvis = rootDir.resolve("../..")
tasks.register<Exec>("jarvisTestarCenarios") {
    group = "jarvis"; description = "Testa a IA local (Ollama) com frases reais"
    workingDir = raizJarvis
    commandLine("cmd", "/c", "node", "scripts/testar-cenarios.mjs")
    isIgnoreExitValue = true
}
tasks.register<Exec>("jarvisTestesCerebro") {
    group = "jarvis"; description = "Roda os testes automáticos do cérebro"
    workingDir = raizJarvis
    commandLine("cmd", "/c", "npm", "test", "-w", "apps/core")
    isIgnoreExitValue = true
}
// TEMPORÁRIO (25/11): baixa o modelo do classificador e testa com frases reais; saída em .jarvis/testes/classificador.txt
tasks.register<Exec>("jarvisClassificador") {
    group = "jarvis"; description = "Baixa nomic-embed-text e testa o classificador de comandos"
    workingDir = raizJarvis
    commandLine("cmd", "/c", "ollama pull nomic-embed-text > .jarvis\\testes\\classificador.txt 2>&1 & node scripts/testar-classificador.mjs >> .jarvis\\testes\\classificador.txt 2>&1")
    isIgnoreExitValue = true
}
// TEMPORÁRIO (25/11): testa o Gemini Live no PC (saída em .jarvis/testes/gemini.txt)
tasks.register<Exec>("jarvisTestarGemini") {
    group = "jarvis"; workingDir = raizJarvis
    commandLine("cmd", "/c", "node scripts/testar-gemini.mjs")
    isIgnoreExitValue = true
}
// TEMPORÁRIO (25/11): testa as fontes rápidas com a internet de verdade (saída em .jarvis/testes/ao-vivo.txt)
tasks.register<Exec>("jarvisTestarAoVivo") {
    group = "jarvis"; workingDir = raizJarvis
    commandLine("cmd", "/c", "node scripts/testar-ao-vivo.mjs")
    isIgnoreExitValue = true
}
// TEMPORÁRIO (26/11): Gemini no PC de ponta a ponta com voz sintética (saída em .jarvis/testes/gemini-pc.txt)
tasks.register<Exec>("jarvisTestarGeminiPc") {
    group = "jarvis"; workingDir = raizJarvis
    commandLine("cmd", "/c", "python apps\\voz\\testar_gemini_pc.py > .jarvis\\testes\\gemini-pc-console.txt 2>&1")
    isIgnoreExitValue = true
}
// TEMPORÁRIO (26/11): copia os erros do celular (crash) para .jarvis/testes/logcat-crash.txt
tasks.register<Exec>("jarvisLogcat") {
    group = "jarvis"; workingDir = raizJarvis
    commandLine("cmd", "/c", "\"%LOCALAPPDATA%\\Android\\Sdk\\platform-tools\\adb.exe\" logcat -d -b crash > .jarvis\\testes\\logcat-crash.txt 2>&1 & \"%LOCALAPPDATA%\\Android\\Sdk\\platform-tools\\adb.exe\" logcat -d -s JarvisEscuta:* JarvisGemini:* MediaPlayer:* > .jarvis\\testes\\logcat-fim.txt 2>&1")
    isIgnoreExitValue = true
}
// TEMPORÁRIO (26/11): abre o app no celular e guarda se ele fechou com erro (.jarvis/testes/abrir-app.txt)
tasks.register<Exec>("jarvisAbrirApp") {
    group = "jarvis"; workingDir = raizJarvis
    dependsOn(":app:installDebug")   // abre só depois de instalar
    val adb = "\"%LOCALAPPDATA%\\Android\\Sdk\\platform-tools\\adb.exe\""
    commandLine("cmd", "/c", "$adb logcat -c -b crash & $adb shell am start -n com.example.jarvisponte/.MainActivity > .jarvis\\testes\\abrir-app.txt 2>&1 & ping -n 9 127.0.0.1 >nul & $adb logcat -d -b crash >> .jarvis\\testes\\abrir-app.txt 2>&1 & $adb shell pidof com.example.jarvisponte >> .jarvis\\testes\\abrir-app.txt 2>&1")
    isIgnoreExitValue = true
}
// TEMPORÁRIO (28/11): roda o que estiver em .jarvis\executar.cmd (montagem do painel, Tailscale, modo reserva no A15).
// Saída em .jarvis\testes\executar.txt. O arquivo é escrito pelo Claude antes de cada clique.
tasks.register<Exec>("jarvisExecutar") {
    group = "jarvis"; description = "Roda .jarvis/executar.cmd e guarda a saída"
    workingDir = raizJarvis
    // com .jarvis/instalar-app.flag presente, compila e instala o app no celular antes
    if (raizJarvis.resolve(".jarvis/instalar-app.flag").let { it.exists() && it.readText().trim() == "1" }) dependsOn(":app:installDebug")
    commandLine("cmd", "/c", "call .jarvis\\executar.cmd > .jarvis\\testes\\executar.txt 2>&1")
    isIgnoreExitValue = true
}
// TEMPORÁRIO (28/11): o "Run" de testDebugUnitTest também roda .jarvis/executar.cmd
subprojects {
    tasks.matching { it.name == "testDebugUnitTest" }.configureEach {
        finalizedBy(":jarvisExecutar")
    }
}
