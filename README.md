<div align="center">

# J.A.R.V.I.S.

**Assistente pessoal por voz que roda em casa: painel web, celular "sempre ouvindo", luz do quarto e IA local + nuvem.**

![Node](https://img.shields.io/badge/Node.js-22+-339933?style=flat-square&logo=nodedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?style=flat-square&logo=typescript&logoColor=white)
![Kotlin](https://img.shields.io/badge/Kotlin-Android-7f52ff?style=flat-square&logo=kotlin&logoColor=white)
![Python](https://img.shields.io/badge/Python-voz-3776ab?style=flat-square&logo=python&logoColor=white)
![Gemini](https://img.shields.io/badge/Gemini_Live-voz_em_tempo_real-4f8df7?style=flat-square&logo=googlegemini&logoColor=white)
![Ollama](https://img.shields.io/badge/Ollama-IA_local-111?style=flat-square)
![Testes](https://img.shields.io/badge/testes-314_passando-2ea44f?style=flat-square)
![Dependências](https://img.shields.io/badge/cérebro-0_dependências-8b5cf6?style=flat-square)

[O que faz](#o-que-faz) · [Arquitetura](#arquitetura) · [Segurança](#segurança) · [Como rodar](#como-rodar) · [English](#english)

</div>

---

## O que faz

- **Fala com você:** diga "Jarvis" perto de um celular Android antigo (palavra de ativação offline) e converse por voz em tempo real com o Gemini Live. No PC, segure Alt+Shift.
- **Dois assistentes:** *Jarvis*, mordomo formal, e *Mega Brain*, amigo gaúcho. Cada um com personalidade, voz e cor própria. Troca por voz ou no painel.
- **Controla a casa:** liga, desliga e muda a cor e o brilho da fita de LED pelo Bluetooth LE do celular, incluindo gradientes e efeitos animados (mistura de cores em OKLab). Liga o PC pelo cabo (Wake-on-LAN).
- **Organiza a rotina:** prazos do Moodle, tarefas e notas do Obsidian (busca por palavra e por sentido, com embeddings), clima, notícias, feriados e cotações, Spotify.
- **Painel web:** dashboard em tempo real (SSE) com globo 3D, galáxia de notas, histórico, uso das IAs e saúde do sistema. Tem versão leve para celular (PWA) acessível de fora de casa pelo Tailscale.
- **Continua funcionando sem o PC:** uma cópia do cérebro roda no próprio celular (Termux) e assume quando o PC desliga. O que foi anotado nesse meio-tempo volta para o PC.

## Arquitetura

```mermaid
flowchart LR
  subgraph Celular["📱 Android (Kotlin)"]
    W[Vosk: palavra de ativação] --> G[Gemini Live: voz]
    P[Ponte: LED via BLE]
    R[(Cérebro reserva<br/>Termux)]
  end
  subgraph PC["🖥️ PC (Windows)"]
    C[Cérebro Node.js<br/>apps/core] --> O[(Ollama local)]
    C --> CL[Claude: tarefas longas]
    C --> OB[(Obsidian + SQLite FTS5)]
    D[Painel TS + three.js<br/>apps/dashboard] <-->|SSE| C
    V[Voz Python<br/>apps/voz] --> C
  end
  G -- ferramentas --> C
  C -- eventos --> P
  C -. pacote a cada 10 min .-> R
  iPhone[📲 iPhone / PWA] -- Tailscale --> D
```

| Pasta | O que é |
| --- | --- |
| `apps/core` | Cérebro: servidor HTTP em Node puro (sem dependências), roteador de intenções, IA local, ferramentas, segurança |
| `apps/dashboard` | Painel: Vite + TypeScript + Tailwind v4 + three.js |
| `apps/mobile` | App Android "Jarvis Ponte": escuta, Gemini Live, LED, carrossel de telas |
| `apps/voz` | Voz no PC: Gemini Live com áudio local, reserva com Whisper + edge-tts |
| `scripts/` | Agente da bandeja do Windows, instaladores, modo reserva |

## Segurança

Feito para ficar ligado 24 h numa rede de casa, então a segurança faz parte do projeto:

- **Token obrigatório** para qualquer aparelho que não seja o próprio PC. O celular só alcança as rotas de que precisa.
- **Proteção contra sites maliciosos:** bloqueio de Origin estranho, de DNS rebinding (Host fora da lista) e de formulário forjado (só JSON).
- **Acesso de fora:** só pela rede privada Tailscale, mais senha com sessão em cookie `HttpOnly`/`SameSite=Strict`. Depois de 5 senhas erradas, o aparelho fica bloqueado por 15 minutos.
- **Senha de voz** guardada só como hash (scrypt + sal), e ela nunca vai para o log.
- **Protocolo Zero:** trava geral de ações sensíveis. Desligar o PC exige confirmação dupla e dá para cancelar.
- **Notas privadas** do Obsidian nunca saem do PC nem vão para a nuvem.

## Como rodar

**Requisitos:** Node 22+, Python 3.11+ (voz), Ollama (opcional), Android Studio (app).

```bash
npm install
cp .env.example .env                                    # gere um JARVIS_TOKEN forte (32+ caracteres)
cp config/jarvis.config.example.json config/jarvis.config.json
npm run painel                                          # monta o painel
npm run cerebro                                         # http://127.0.0.1:7777
npm test                                                # testes do cérebro
```

- **App Android:** abra `apps/mobile` no Android Studio. Baixe o modelo Vosk pt-BR pequeno em [alphacephei.com/vosk/models](https://alphacephei.com/vosk/models) e coloque em `app/src/main/assets/model-pt/`.
- **Modo reserva no celular:** com o cabo USB, rode `node scripts/reserva/instalar-celular.mjs`.

## Tecnologias

Node.js (`node:http`, `node:sqlite` FTS5, `node:test`) · TypeScript · Vite · Tailwind v4 · three.js · Kotlin · Vosk · Gemini Live (WebSocket, áudio 16/24 kHz) · Ollama (qwen3, nomic-embed-text) · Claude · Python · Bluetooth LE (GATT) · Server-Sent Events · Tailscale · Termux

---

## English

**JARVIS** is a self-hosted personal voice assistant. An old Android phone listens for a wake word (offline, Vosk) and talks in real time through Gemini Live. A dependency-free Node.js "brain" on the PC routes intents to a local LLM (Ollama) or to Claude, reads Moodle deadlines and Obsidian notes (full-text + embedding search), and controls a Bluetooth LED strip through the phone. A TypeScript/three.js dashboard shows everything live over SSE, with a lightweight PWA for iPhone reachable over Tailscale. If the PC is off, a copy of the brain running in Termux on the phone takes over and syncs back later.

Highlights: zero-dependency HTTP server with token auth, CSRF/DNS-rebinding protection and remote sessions; 314 automated tests; offline-first design; Kotlin Android app with BLE, audio echo cancellation and a foreground service.

<div align="center"><sub>Feito por <a href="https://github.com/Maure7">Maurício Carvalho</a> · projeto pessoal, uso doméstico</sub></div>
