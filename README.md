<!--
INSTRUÇÕES PARA A IA (leia antes de qualquer coisa)
Este README é a memória do projeto "RPG Maker MV Online" e cobre QUATRO arquivos:
  1. MultiplayerBeta.js       -> plugin (cliente) para RPG Maker MV
  2. server.js                -> servidor Node.js (Socket.IO + SQLite)
  3. painel_servidor.py       -> painel em Python/Tkinter que liga/desliga o servidor
  4. GERAR_EXE_PAINEL.bat     -> script que instala dependências e gera o PainelServidor.exe
O usuário envia este arquivo junto com o(s) arquivo(s) que quer alterar.

REGRAS:
1. Trate o CÓDIGO enviado como a fonte da verdade; se o README divergir do código, avise o usuário e corrija o README.
2. Sempre que alterar qualquer um dos 4 arquivos, entregue no FINAL da resposta um README ATUALIZADO e completo, com:
   - nova versão do componente alterado (e no cabeçalho do próprio arquivo de código)
   - nova entrada no topo do Changelog (o que mudou e por quê)
   - ajustes nas seções afetadas (parâmetros, protocolo, regras, abas do painel, limites, solução de problemas)
   - atualização do "Mapa do código" se funções foram criadas, renomeadas ou removidas
3. Se mudar um evento do protocolo (nome ou dados), atualize o plugin E o servidor, e a tabela de protocolo.
4. Não apague entradas antigas do Changelog.
5. Mantenha este bloco de instruções intacto no topo.
6. Itens marcados com [PREENCHER] dependem de informação que só o usuário tem. Pergunte antes de inventar.
7. Identidade: autor = Matheus Henrique; marca = Looming Light Games (logo em assets/LoomingLight.png). Mantenha a logo no topo e a seção "Licença e autor". Não escreva "®" (a marca ainda não está registrada); use apenas o nome.
-->

<div align="center">

<img src="assets/LoomingLight.png" alt="Looming Light Games" width="220"/>

**Looming Light Games** · por Matheus Henrique

</div>

# RPG Maker MV Online

<div align="center">

![Plugin](https://img.shields.io/badge/Plugin-v1.3-00bfff?style=for-the-badge)
![Servidor](https://img.shields.io/badge/Servidor-v1.1-4caf50?style=for-the-badge)
![Painel](https://img.shields.io/badge/Painel-v1.2.0-ff9800?style=for-the-badge)
![RPG Maker](https://img.shields.io/badge/RPG_Maker-MV-8bc34a?style=for-the-badge)
![Node](https://img.shields.io/badge/Node.js-22+-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Python](https://img.shields.io/badge/Python-3.10+-3776AB?style=for-the-badge&logo=python&logoColor=white)
![Platform](https://img.shields.io/badge/Painel-Windows-0078D6?style=for-the-badge&logo=windows)

</div>

Transforme um jogo do **RPG Maker MV** em um jogo **online**: contas com login, até 3 personagens por conta, jogadores vendo uns aos outros no mapa, chat global, NPCs e monstros sincronizados, **batalha em grupo** e progresso salvo no servidor. O projeto inclui um **painel gráfico** para ligar e desligar o servidor, acompanhar quem está online, **publicar o jogo na internet com um link** (sem mexer no roteador) e **gerar um pacote do jogo para celular** com endereço fixo (Tailscale).

---

## 📑 Sumário

1. [Visão geral: como as 4 peças se conectam](#1--visão-geral-como-as-4-peças-se-conectam)
2. [Estrutura de pastas recomendada](#2--estrutura-de-pastas-recomendada)
3. [Requisitos](#3--requisitos)
4. [Instalação passo a passo](#4--instalação-passo-a-passo)
5. [Primeiro uso (resumo rápido)](#5--primeiro-uso-resumo-rápido)
6. [O Painel do Servidor, aba por aba](#6--o-painel-do-servidor-aba-por-aba)
7. [Jogando: 4 formas de acessar](#7--jogando-4-formas-de-acessar)
8. [O Servidor (`server.js`)](#8--o-servidor-serverjs)
9. [O Plugin (`MultiplayerBeta.js`)](#9--o-plugin-multiplayerbetajs)
10. [Batalha em grupo](#10--batalha-em-grupo)
11. [O gerador do painel (`GERAR_EXE_PAINEL.bat`)](#11--o-gerador-do-painel-gerar_exe_painelbat)
12. [Segurança](#12--segurança)
13. [Protocolo cliente ↔ servidor](#13--protocolo-cliente--servidor)
14. [Mapa do código](#14--mapa-do-código)
15. [Alterações no núcleo do RPG Maker](#15--alterações-no-núcleo-do-rpg-maker)
16. [Limitações conhecidas](#16--limitações-conhecidas)
17. [Solução de problemas](#17--solução-de-problemas)
18. [Subindo para o GitHub (`.gitignore`)](#18--subindo-para-o-github-gitignore)
19. [Changelog](#19--changelog)
20. [Licença e autor](#20--licença-e-autor)

---

## 1. 🧩 Visão geral: como as 4 peças se conectam

| Arquivo | Papel | Roda onde |
|---------|-------|-----------|
| `MultiplayerBeta.js` | **Plugin / cliente.** Fica dentro do jogo. Faz login, mostra outros jogadores, chat, batalha em grupo | No jogo (navegador, Playtest ou celular) |
| `server.js` | **Servidor.** Guarda contas, personagens e salvamentos (banco SQLite), repassa posições, chat, monstros e batalhas. Também entrega os arquivos do jogo para o navegador e informa a **versão do jogo** | Node.js, no seu PC/servidor |
| `painel_servidor.py` | **Painel.** Janela para ligar/desligar o servidor, ver jogadores online, log, contas, personagens, publicar um link público, ativar o endereço fixo (Tailscale) e gerar o pacote do celular | Python/Tkinter (ou `.exe`) no seu PC |
| `GERAR_EXE_PAINEL.bat` | **Gerador.** Instala as dependências e cria o `PainelServidor.exe` | Windows |

```
                      ┌──────────────────────────────────────────┐
                      │        PAINEL  (PainelServidor)          │
                      │ liga/desliga • log • contas • publicar • │
                      │ celular (Tailscale + pacote .zip)        │
                      └──────────────┬───────────────────────────┘
                     inicia "node server.js"  │  lê o log (@@EVT) e o data.db (somente leitura)
                                             ▼
┌──────────────────┐   Socket.IO    ┌──────────────────────┐    ┌───────────────┐
│ JOGO + PLUGIN    │◄──────────────►│   SERVIDOR           │───►│ data.db       │
│ MultiplayerBeta  │  (login, chat, │   server.js (Node)   │    │ (SQLite)      │
│ navegador/Playtest│  posições…)   └──────────┬───────────┘    └───────────────┘
│ /celular         │                           │ (opcional) entrega o jogo (GAME_DIR)
└──────────────────┘                           ▼
        ▲              link público      ┌─────────────┐   link temporário (muda a cada vez)
        ├────────────────────────────────│ cloudflared │
        │                                └─────────────┘
        │              endereço fixo     ┌─────────────┐
        └────────────────────────────────│  Tailscale  │   https://seu-pc.xxxx.ts.net (permanente)
          celular (pacote) / navegador   │   Funnel    │
                                         └─────────────┘
```

**Em uma frase:** o painel liga o servidor; o servidor guarda tudo e conecta os jogadores; o plugin é o que o jogador usa dentro do jogo; o gerador transforma o painel em um `.exe` fácil de abrir.

**Como o painel conversa com o servidor:** o painel inicia o `server.js` como um processo filho e lê o que ele imprime. Linhas que começam com `@@EVT {json}` são mensagens para o painel (servidor pronto, lista de jogadores online, nova conta, novo personagem). Para desligar, o painel envia a palavra `stop` ao servidor, que salva a posição de todos antes de fechar. Para o pacote do celular, o painel também consulta `http://127.0.0.1:<porta>/__mp/build` para saber a versão atual do jogo.

---

## 2. 📁 Estrutura de pastas recomendada

Mantenha a pasta do **servidor** *fora* da pasta do **jogo** (o painel e o servidor recusam servir uma pasta de jogo que contenha o servidor, para não expor o banco de dados).

```
MeuProjeto/
├── Jogo/                      ← projeto do RPG Maker MV (tem index.html e a pasta js)
│   └── js/plugins/
│       └── MultiplayerBeta.js
├── Servidor/
│   ├── server.js
│   ├── package.json           ← lista a dependência "socket.io"
│   ├── node_modules/          ← criado pelo "npm install"
│   └── data.db                ← criado automaticamente na primeira execução
└── Painel/
    ├── painel_servidor.py
    ├── GERAR_EXE_PAINEL.bat
    ├── icone.ico              ← obrigatório para gerar o .exe
    ├── icone_64.png           ← obrigatório para gerar o .exe
    ├── pacotes/               ← criado pelo painel: .zip do jogo para celular
    └── dist/PainelServidor.exe  ← criado pelo gerador
```

O gerador e o painel procuram a pasta do servidor automaticamente em `Servidor`, `servidor` ou `server`, na pasta do painel e em até 4 pastas acima. Se estiver em outro lugar, informe o caminho (o gerador pergunta; o painel tem a aba **Configurações**).

---

## 3. ✅ Requisitos

| Item | Versão | Para quê |
|------|--------|----------|
| **RPG Maker MV** | — | Criar e abrir o jogo |
| **Node.js** | **22 ou mais novo** (LTS) | Rodar o servidor (usa o banco SQLite embutido `node:sqlite`) |
| **Python** | 3.10+ com **tkinter** | Só para gerar o painel (marque "Add Python to PATH" e "tcl/tk and IDLE") |
| **Windows** | 10/11 | Painel, gerador `.bat` e download do `cloudflared` |
| **Tailscale** *(opcional)* | conta gratuita | Endereço fixo para o jogo do celular (aba **Celular**) |
| Internet | — | `npm install`, `pip install` e publicação online |

> O **servidor** (`server.js`) em si não depende do Windows; o **painel** e o **gerador** foram feitos para Windows.

---

## 4. 🔧 Instalação passo a passo

### Passo 1 — Instalar o Node.js
1. Baixe a versão **LTS** em [nodejs.org](https://nodejs.org).
2. Instale e, no CMD, confira: `node --version` (deve mostrar `v22` ou maior).

### Passo 2 — Instalar o Python (só para gerar o painel)
1. Baixe em [python.org/downloads](https://www.python.org/downloads).
2. Marque **"Add Python to PATH"** e mantenha **"tcl/tk and IDLE"**.
3. Confira: `python --version`.

### Passo 3 — Colocar o plugin no jogo
1. Copie `MultiplayerBeta.js` para `Jogo/js/plugins/`.
2. No RPG Maker MV: **Ferramentas → Gerenciador de Plugins**, adicione e **ative** `MultiplayerBeta`.
3. Cadastre pelo menos um **ator** no Banco de Dados (cada ator vira uma classe jogável). Atores sem nome não aparecem.
4. Ajuste os [parâmetros](#parâmetros-do-plugin) se precisar. **Não preencha** o parâmetro *Versão do pacote (automático)*: o painel faz isso ao gerar o pacote do celular.

### Passo 4 — Preparar o servidor
1. Coloque `server.js` na pasta `Servidor`.
2. Garanta que existe um `package.json` com a dependência `socket.io`. Se ainda não existir, abra o CMD na pasta `Servidor` e rode:
   ```bash
   npm init -y
   npm install socket.io
   ```
   (o `GERAR_EXE_PAINEL.bat` roda `npm install` nessa pasta por você, mas precisa que o `package.json` exista)
3. Teste: `node server.js` — deve aparecer `Servidor rodando na porta 3000`. Feche com `Ctrl + C`.

### Passo 5 — Gerar o painel (`.exe`)
1. Coloque na pasta `Painel`: `painel_servidor.py`, `GERAR_EXE_PAINEL.bat`, `icone.ico` e `icone_64.png`.
2. Dê dois cliques em **`GERAR_EXE_PAINEL.bat`**. Ele executa 6 etapas (veja a [seção 11](#11--o-gerador-do-painel-gerar_exe_painelbat)).
3. Ao terminar, abre a pasta `dist` com o **`PainelServidor.exe`**.

> Alternativa sem gerar o `.exe`: rode direto `python painel_servidor.py` (precisa só do Python com tkinter).

### Passo 6 — Primeira abertura do painel
Abra o `PainelServidor.exe`. Ele procura o servidor sozinho. Se aparecer aviso em vermelho, veja a [Solução de problemas](#17--solução-de-problemas) ou a aba **Configurações**.

---

## 5. 🚀 Primeiro uso (resumo rápido)

1. Abra o **PainelServidor.exe**.
2. Aba **Configurações**: confira a **pasta do servidor** e (opcional, para jogar no navegador e gerar o pacote do celular) escolha a **pasta do jogo** (a do projeto do RPG Maker). Clique **SALVAR**.
3. Clique **LIGAR SERVIDOR**. O selo muda para **● ONLINE**.
4. Abra o jogo:
   - **Playtest do RPG Maker:** inicie o jogo pelo editor (o plugin conecta em `http://localhost:3000`); ou
   - **Navegador:** clique em **ABRIR NO NAVEGADOR** no painel (precisa da pasta do jogo configurada).
5. Na tela de login do jogo: **Criar conta**, depois crie um **personagem** e entre.
6. Para jogar com amigos pela internet: aba **Publicar Online → PUBLICAR ONLINE** e envie o link; ou, para o **celular**, aba **Celular** (endereço fixo + pacote).

---

## 6. 🖥️ O Painel do Servidor, aba por aba

### Cabeçalho (sempre visível)

| Elemento | Função |
|----------|--------|
| **ABRIR NO NAVEGADOR** | Abre `http://localhost:<porta>/`. Só fica ativo com o servidor **ONLINE** e a **pasta do jogo** configurada |
| **Selo de estado** | `● OFFLINE` (vermelho) · `● LIGANDO...` (amarelo) · `● ONLINE` (verde) · `● DESLIGANDO...` (amarelo) |
| **LIGAR / DESLIGAR SERVIDOR** | Liga o servidor; com ele ligado vira "DESLIGAR". Em "LIGANDO" vira "CANCELAR". Se houver jogadores conectados, o painel pergunta antes de desligar |
| **Linha de aviso** | Mostra problemas (pasta do servidor não encontrada, Node.js ausente) ou o link público quando publicado |

### Cartões de resumo

| Cartão | Mostra |
|--------|--------|
| **JOGADORES ONLINE** | Contas conectadas agora (inclui quem ainda escolhe personagem) |
| **CONTAS CADASTRADAS** | Total de contas no banco |
| **TEMPO LIGADO** | Tempo desde que o servidor ficou ONLINE (`hh:mm:ss`) |
| **PORTA** | Porta configurada (padrão 3000) |

### Aba **Jogadores Online**
Tabela em tempo real:

| Coluna | Significado |
|--------|-------------|
| **Personagem** | Nome do personagem; `(escolhendo personagem)` se ainda está na seleção |
| **Conta** | Usuário da conta |
| **Mapa** | Nome do mapa no editor (ou "Mapa N") |
| **Situação** | `No jogo`, `Em batalha` ou `Selecionando personagem` |

Verde = dentro do jogo; amarelo = ainda escolhendo personagem.

### Aba **Log em Tempo Real**
- Mostra tudo o que o servidor registra, com horário e cores: verde (login/entrada), azul (registro, chat, personagens), amarelo (logout/saídas/monstros), vermelho (erros).
- **Rolagem automática:** acompanha as linhas novas.
- **Limpar:** esvazia a tela (o arquivo `servidor.log` não é apagado).
- A tela guarda as últimas 2000 linhas; **tudo é gravado em `servidor.log`** ao lado do painel.

### Aba **Contas Cadastradas**
- Campo **Buscar** filtra por usuário; botão **Atualizar** recarrega o banco.
- Colunas: **ID**, **Usuário**, **Criada em**, **Situação** (`ONLINE` quando conectada).
- O painel lê o banco em modo **somente leitura** e **nunca lê a senha**.
- Se aparecer "Banco de dados ainda não criado", ligue o servidor uma vez.

### Aba **Personagens**
Colunas: **ID**, **Personagem**, **Conta**, **Classe (ator)** (número do ator no banco do RPG Maker, ex.: `#1`), **Nível**, **Último mapa**, **Atualizado**, **Situação**. No topo: total de personagens e quantos estão dentro do jogo agora. O painel **não lê o campo de salvamento**.

### Aba **Publicar Online**
Coloca o jogo na internet com um **link https gratuito e temporário** (túnel *Cloudflare quick tunnel*), sem abrir portas no roteador.

1. Ligue o servidor.
2. Configure a **pasta do jogo** (aba Configurações).
3. Clique **PUBLICAR ONLINE**. Na primeira vez, o painel oferece baixar o `cloudflared.exe` (cerca de 40 MB) para a pasta do painel.
4. Aguarde até ~30 segundos. O link aparece, **é copiado automaticamente** e pode ser copiado/aberto pelos botões **Copiar** e **Abrir**.
5. Envie o link aos amigos: eles jogam pelo navegador (computador ou celular).

Detalhes importantes:
- **O link muda a cada publicação** e deixa de funcionar quando você para a publicação ou o servidor. Para um endereço que **não muda**, use a aba **Celular** (Tailscale).
- O seu computador precisa ficar **ligado e sem suspensão** enquanto o jogo estiver no ar.
- **Publicar automaticamente quando o servidor ligar:** caixa de seleção para fazer isso sem cliques.
- ⚠️ **Qualquer pessoa com o link pode criar uma conta.** Compartilhe só com quem você confia. *(Código de convite está previsto para uma próxima etapa.)*
- Se o download falhar, baixe `cloudflared-windows-amd64.exe` em [github.com/cloudflare/cloudflared/releases](https://github.com/cloudflare/cloudflared/releases) e salve como `cloudflared.exe` ao lado do painel.
- Se o link demorar mais de 45 segundos, o painel avisa e encerra a tentativa.

### Aba **Celular** *(novo no painel v1.2.0)*
Prepara o jogo para rodar **dentro de um aplicativo no celular** (ex.: MaldiVes, no Android). Como o jogo do celular guarda o endereço do servidor dentro dele, o endereço precisa ser **fixo**. A aba tem dois passos:

**1) Endereço fixo do servidor**

| Elemento | Função |
|----------|--------|
| **Campo de endereço** | O endereço fixo que será gravado no pacote (deve começar com `http://` ou `https://`) |
| **Salvar** | Guarda o endereço digitado em `painel_config.json` (`fixed_url`). Use se você já tem um endereço fixo próprio (ex.: um domínio) |
| **Ativar com Tailscale** | Liga o **Tailscale Funnel** na porta do servidor e preenche o campo com `https://<nome-do-pc>.<rede>.ts.net`. Exige: servidor ONLINE, Tailscale instalado e conectado, e HTTPS + Funnel liberados na conta Tailscale |
| **Parar** | Desliga o Funnel (`tailscale funnel reset`). Só fica ativo se foi este painel que ativou nesta sessão |

O botão **Ativar com Tailscale** conversa com o programa do Tailscale pela linha de comando e trata os casos comuns: programa não encontrado (oferece abrir a página de download), Tailscale desconectado, MagicDNS desativado, **Funnel ainda não liberado na conta** (mostra o motivo e oferece abrir a página certa de liberação) e demora/recusa do comando.

**2) Pacote para o celular**

| Elemento | Função |
|----------|--------|
| **GERAR PACOTE PARA CELULAR** | Cria `pacotes/RPG-Online-celular-AAAAMMDD-HHMM.zip` ao lado do painel. Exige servidor **ONLINE**, **pasta do jogo** configurada e um endereço fixo (ou, se confirmado, o link temporário atual) |
| **Abrir pasta dos pacotes** | Abre a pasta `pacotes` |

O que o pacote contém e como é feito:
- Uma pasta `RPG-Online/` com o jogo inteiro, **sem mexer no seu projeto** (só a cópia dentro do `.zip` é alterada).
- Dentro da cópia de `js/plugins.js`, o painel escreve o **endereço do servidor** (`ServerURL`) e a **versão do jogo** (`BuildStamp`) nos parâmetros do plugin `MultiplayerBeta`. Se o plugin não estiver na lista ou estiver desligado (OFF), o painel avisa e não gera.
- Ficam **de fora**: pastas `.git`, `node_modules`, `save`, `__MACOSX`, `.vscode`, `.idea`; arquivos `Game.rpgproject`, `package.json`, `Thumbs.db`, `.DS_Store`, `desktop.ini`; extensões `.rpgproject`, `.bak`, `.tmp`, `.log`.
- Um `LEIA-ME.txt` com o passo a passo para o celular e o endereço/versão usados.
- Depois de criar, o painel confere o `.zip` (integridade e se o endereço foi gravado), abre a pasta e mostra uma mensagem.
- A **versão do jogo** vem do próprio servidor (`/__mp/build`), então o pacote e o servidor sempre calculam do mesmo jeito (veja [seção 8](#versão-do-jogo-pacotes-de-celular)).

### Aba **Configurações**

| Campo | Função |
|-------|--------|
| **Porta do servidor** | De 1 a 65535 (padrão `3000`). Se mudar, veja [Porta diferente de 3000](#porta-diferente-de-3000) |
| **Pasta do servidor** | Pasta que contém o `server.js` (botão **Procurar...**) |
| **Pasta do jogo (navegador e pacote do celular)** | Pasta do **projeto do RPG Maker** (a que tem `index.html` e `js/rpg_core.js`). **Não pode conter a pasta do servidor.** É a pasta usada para o navegador, para a publicação e para o pacote do celular |
| **Ligar o servidor automaticamente ao abrir o painel** | Liga sozinho ao abrir |
| **SALVAR** | Valida e grava. Se o servidor estiver ligado, é preciso desligar e ligar para aplicar |

Mais abaixo, a aba mostra a versão do **Node.js** detectada (✔/✘), o local do banco (`data.db`) e o aviso de segurança.

### Fechar o painel
Fechar a janela **desliga o servidor** (com confirmação), o túnel e, se o painel tiver ativado, o **Funnel do Tailscale** (para o endereço público não ficar apontando para o nada). As posições dos jogadores são salvas antes.

### Arquivos criados ao lado do painel

| Arquivo / pasta | Conteúdo |
|-----------------|----------|
| `painel_config.json` | Suas configurações (porta, pastas, ligar/publicar automático, `fixed_url` = endereço fixo) |
| `servidor.log` | Histórico completo do log |
| `painel_erro.log` | Erros do próprio painel |
| `cloudflared.exe` | Programa do túnel (baixado na 1ª publicação) |
| `pacotes/` | Pacotes `.zip` para celular já gerados |

---

## 7. 🌐 Jogando: 4 formas de acessar

| Forma | Como | Para quem |
|-------|------|-----------|
| **Playtest do RPG Maker** | Abra o jogo pelo editor com o servidor ligado. O plugin usa `ServerURL` (padrão `http://localhost:3000`) | Você, testando |
| **Navegador local** | Painel → **ABRIR NO NAVEGADOR** (`http://localhost:<porta>/`). Exige a pasta do jogo configurada | Você, ou rede local |
| **Link público (temporário)** | Painel → **Publicar Online** | Amigos pela internet |
| **Celular (pacote + endereço fixo)** | Painel → aba **Celular** | Amigos no celular (Android + MaldiVes) |

Quando o jogo é aberto no navegador (qualquer endereço `http/https`) e `ServerURL` está em `auto`, o plugin se conecta **ao mesmo endereço de onde o jogo foi carregado** — por isso o link público funciona sem configuração extra.

### Porta diferente de 3000
Se mudar a porta no painel, no **Playtest** o plugin precisa saber: altere o parâmetro **URL do servidor** do plugin para `http://localhost:<nova porta>`. No navegador (`auto`) nada precisa mudar.

### Celular (pacote + endereço fixo)
Fluxo completo:
1. No PC: ligue o servidor, aba **Celular → Ativar com Tailscale** (ou cole um endereço fixo seu e **Salvar**).
2. **GERAR PACOTE PARA CELULAR** e envie o `.zip` ao celular.
3. No celular: extraia o `.zip` (vai surgir a pasta `RPG-Online`) e abra essa pasta no aplicativo (MaldiVes). Precisa de internet (Wi-Fi ou dados): o jogo baixa o cliente de rede (`/socket.io/socket.io.js`) do servidor.
4. Na tela de login deve aparecer **"Conectado!"**. Crie a conta e jogue.
5. O PC precisa estar **ligado, com o servidor ONLINE e o Tailscale/Funnel ativo** enquanto alguém joga.

**Trocar o endereço sem refazer o pacote:** em jogos de pacote (onde o endereço do servidor é diferente do endereço de onde o jogo foi aberto), a tela de login mostra **"Servidor: ... (alterar)"**. Tocando ali (ou escolhendo com o controle e apertando **OK**), o jogador informa um novo endereço, que fica guardado **naquele aparelho** (`localStorage`, chave `mp_server_url`) e vale mais que qualquer outra configuração. **Voltar ao padrão** apaga o endereço guardado.

**Aviso de versão desatualizada:** o servidor calcula uma "versão do jogo" (impressão digital dos arquivos de `data/` e `js/`). O pacote guarda a versão de quando foi gerado. Ao entrar, se as versões forem diferentes, a **seleção de personagem** mostra um aviso amarelo (e uma mensagem no chat ao entrar) pedindo um pacote novo. Detalhes na [seção 8](#versão-do-jogo-pacotes-de-celular). No navegador/Playtest o aviso nunca aparece (não há versão gravada).

---

## 8. 🛠️ O Servidor (`server.js`)

### O que ele faz
- Guarda **contas**, **personagens** e **salvamentos** em um banco SQLite (`data.db`, criado ao lado do `server.js`).
- Autentica jogadores, controla quem está em cada mapa e repassa posições, chat e estado de batalha.
- Decide quem é o **"regente"** de cada mapa (o jogador que move os NPCs) e passa o comando adiante quando ele sai, entra em batalha ou minimiza a janela.
- Controla o estado dos **monstros** (livre / lutando / derrotado) e o renascimento.
- Intermedia a **batalha em grupo** (pedidos, comandos e quadros de vídeo).
- Entrega os **arquivos do jogo** para o navegador (opcional), com cache e compressão gzip.
- Calcula a **versão do jogo** e a informa no login e em `/__mp/build`.
- Desliga com segurança (salva a posição de todos e fecha o banco).

### Variáveis de ambiente (o painel define por você)

| Variável | Padrão | Função |
|----------|--------|--------|
| `PORT` | `3000` | Porta do servidor |
| `GAME_DIR` | vazio | Pasta do jogo a ser entregue ao navegador (e usada para calcular a versão do jogo) |
| `PAINEL` | — | `1` = o servidor desliga junto se o painel fechar bruscamente |
| `COOP_ASK_MS` | `20000` | Tempo (ms) que o anfitrião tem para aceitar um pedido de ajuda |
| `MIN_PROTOCOL` | `0` | Jogos com protocolo **menor** que este valor são recusados no login ("Seu jogo está muito desatualizado..."). Subir só quando houver mudança incompatível entre plugin e servidor |
| `BUILD_CACHE_MS` | `20000` | Por quanto tempo (ms) o servidor reaproveita a versão do jogo já calculada antes de recalcular |

Rodando sem o painel: `node server.js` (no Windows: `set PORT=3000` e `set GAME_DIR=C:\caminho\do\jogo` antes, se quiser).

### Versão do jogo (pacotes de celular)
- A versão é um *hash* (SHA-1, 10 caracteres) dos arquivos das pastas `data/` e `js/` do `GAME_DIR`, em ordem de nome. **Mudar mapa, evento, banco de dados ou plugin muda a versão.** Mudar só imagem/áudio (pastas `img/`, `audio/`) **não** muda.
- **Ficam de fora do cálculo:** `js/plugins.js` (muda de um pacote para outro, pois leva o endereço), as pastas `.git`, `node_modules`, `save`, `__MACOSX`, `.vscode`, `.idea`, os arquivos `Game.rpgproject`, `package.json`, `Thumbs.db`, `.DS_Store`, `desktop.ini` e as extensões `.rpgproject`, `.bak`, `.tmp`, `.log`. É a **mesma lista** que o painel deixa de fora do pacote; assim a versão do pacote extraído é igual à do servidor.
- O resultado é guardado em cache por `BUILD_CACHE_MS` (20 s). Depois de editar o jogo, a versão nova só aparece após esse tempo.
- Sem `GAME_DIR`, a versão é vazia e o aviso de desatualizado nunca dispara.
- **Endereço HTTP `GET /__mp/build`** (usado pelo painel): responde `{"build":"…","protocol":1}`. Só funciona com `GAME_DIR` definido.

### Regras de contas e personagens

| Regra | Valor |
|-------|-------|
| Usuário | 3 a 16 caracteres: letras (sem acento), números ou `_`; único (sem diferenciar maiúsculas) |
| Senha | 6 a 64 caracteres; guardada com *hash* `scrypt` + sal individual |
| Nome do personagem | 3 a 16 caracteres: letras (inclui acentuadas), números, espaço, `_` ou `-`; único no servidor |
| Nomes reservados | `admin`, `administrador`, `gm`, `system`, `sistema`, `servidor`, `server`, `moderador` |
| Personagens por conta | 3 |
| Classe (ator) | Número do ator entre 1 e 999 |
| Sessão | Uma conta só pode estar online uma vez ("Esta conta já está online.") |
| Tentativas de login/registro | Máximo de 8 por conexão ("Muitas tentativas. Reinicie o jogo.") |

### Limites e temporizações

| Item | Valor |
|------|-------|
| Chat | até 120 caracteres; máx. 5 mensagens em 10 s e mín. 700 ms entre mensagens; histórico das últimas 50 (envia as 20 últimas ao entrar) |
| Salvamento (`char:save`) | mín. 1,5 s entre salvamentos; máx. 3.000.000 caracteres |
| Posição do jogador | gravada ao trocar de mapa e a cada 15 s (se mudou) |
| Luta travada | monstro é liberado após 10 min |
| Renascimento | limitado entre 5 s e 3600 s (padrão 30 s vem do plugin) |
| Ajudantes por batalha | até 3 |
| Pedido de ajuda | 20 s para o anfitrião responder |
| Quadros de vídeo | até 300 KB cada; no máximo ~22 por segundo por anfitrião |
| NPCs por envio | até 300 |

### Banco de dados (`data.db`)

| Tabela | Campos principais |
|--------|-------------------|
| `accounts` | `id`, `username` (único), `salt`, `hash`, `created_at` |
| `characters` | `id`, `account_id`, `name` (único), `actor_id`, `level`, `map_id`, `map_name`, `x`, `y`, `dir`, `save`, `created_at`, `updated_at` |

**Backup:** com o servidor **desligado**, copie o arquivo `data.db`. Para zerar tudo (contas e personagens), desligue o servidor e apague o `data.db` (ele será recriado).

### Entrega do jogo ao navegador
Quando `GAME_DIR` está definido, o servidor entrega os arquivos com `Cache-Control: no-cache` + `ETag` (responde `304` se nada mudou), gzip para `.html/.js/.json/.css/.svg/.txt`, suporte a `Range` (áudio/vídeo) e **bloqueia** `.db`, `.log`, `.rpgproject` e qualquer caminho com pasta/arquivo começando por `.`. Se `GAME_DIR` contiver a pasta do servidor, o recurso é **desativado** por segurança.

---

## 9. 🎮 O Plugin (`MultiplayerBeta.js`)

### Funcionalidades

| Recurso | O que faz |
|---------|-----------|
| **Login e contas** | Tela de login substitui a tela de título. **Entrar** / **Criar conta** (criar já entra automaticamente) |
| **Seleção de personagem** | 3 slots por conta; criar (nome + classe) e excluir |
| **Classes = atores** | Cada ator do Banco de Dados vira uma classe na criação |
| **Nome do personagem** | O nome exibido no jogo é o do **personagem**, não o da conta |
| **Jogadores no mapa** | Vê os outros jogadores do mesmo mapa (sprite, direção, velocidade) com nome sobre a cabeça |
| **Chat global** | `T` abre, `Enter` envia, `Esc` cancela. Também há o botão **💬** fixo na tela, o botão **Enviar** e o comando **Chat** no menu do jogo |
| **Salvamento no servidor** | Automático (comprimido com LZString quando disponível). "Salvar" do menu vira **"Trocar personagem"** |
| **NPCs sincronizados** | Eventos com `<sync>` se movem igual para todos |
| **Monstros** | Eventos com `<monster>`: um jogador por vez, renascem depois |
| **Batalha em grupo** | Amigo entra na sua batalha e vê a luta animada |
| **Ícone de batalha** | Quem luta mostra espadas para os outros |
| **Reconexão** | Se a conexão cair, volta ao login com o aviso "Conexão com o servidor perdida." |
| **Toque próprio** *(v1.3)* | O plugin detecta o toque por `touch`, `pointer`, mouse e `TouchInput`, sem depender do `click` do navegador, e aciona o elemento uma única vez |
| **Teclado do jogo** *(v1.3)* | Teclado desenhado pelo plugin (botão **⌨** ou controle), para quando o teclado do aparelho não abre |
| **Controle nas telas de conta** *(v1.3)* | Login, endereço do servidor e criação de personagem podem ser usados só com setas e **OK** |
| **Teclado/controle na seleção de personagem** | ◀ ▶ escolhem o slot e **OK** entra (ou cria) |
| **Controle na tela (D-pad)** | Botão 🎮 liga/desliga setas, **OK** e **MENU** na tela. Ligado, tocar no mapa **não** move o personagem |
| **Trocar o servidor no aparelho** | Em jogos de pacote, a tela de login mostra "Servidor: ... (alterar)" para informar um novo endereço |
| **Aviso de versão desatualizada** | Aviso amarelo na seleção de personagem (e no chat) se o pacote for mais antigo que o jogo do servidor |

### Parâmetros do plugin

| Parâmetro | Padrão | Descrição |
|-----------|:------:|-----------|
| **URL do servidor** (`ServerURL`) | `auto` | `auto` usa o endereço de onde o jogo foi aberto (navegador/link). No Playtest/executável, use `http://localhost:3000` ou o link publicado. Nos pacotes de celular, o painel escreve aqui o endereço fixo |
| **Versão do pacote (automático)** (`BuildStamp`) | vazio | Preenchido **sozinho pelo painel** ao gerar o pacote do celular. **Não mexa.** Vazio = nunca mostra o aviso de desatualizado |
| **Modo diagnóstico (só para testes)** (`Diagnostics`) | `false` | Mostra no topo da tela os contadores `touch`, `pointer`, `mouse`, `jogo`, `teclas` e `acertos` (toques que caíram em um elemento do plugin). **Desligue** depois do teste |
| **Teclado do jogo** (`OnScreenKeyboard`) | `auto` | `auto`: abre pelo botão **⌨** ou pelo controle. `always`: abre ao tocar no campo, no lugar do teclado do aparelho. `never`: desligado |
| **Mostrar meu próprio nome** (`ShowOwnName`) | `true` | Exibe o nome do seu personagem sobre a própria cabeça |
| **Batalha em grupo** (`CoopBattle`) | `true` | Permite entrar na batalha de um amigo |
| **Quadros por segundo do vídeo** (`CoopFps`) | `10` | 2 a 20. Mais = mais fluido e mais internet |
| **Tamanho do vídeo (%)** (`CoopScale`) | `75` | 25 a 100. Menos = mais leve |
| **Qualidade do vídeo (%)** (`CoopQuality`) | `60` | 20 a 95 (JPEG). Menos = mais leve |

Constantes internas: `MAX_SLOTS = 3`, `AUTOSAVE_MS = 30000`, `PROTOCOL = 1` (versão da "conversa" com o servidor, enviada no login) e `DPAD_KEY = 'mp_dpad'` (onde fica guardada a escolha do D-pad).

### Qual endereço de servidor o plugin usa (da maior para a menor prioridade)
1. Endereço digitado pelo jogador em **"(alterar)"** na tela de login (guardado no aparelho, `localStorage`: `mp_server_url`).
2. Se o jogo foi aberto em `http/https` e `ServerURL` é `auto` (ou aponta para `localhost`/`127.0.0.1`): o **mesmo endereço de onde o jogo veio**.
3. Se `ServerURL` está vazio/`auto` fora do navegador: `http://localhost:3000`.
4. Caso contrário: o valor de `ServerURL` (é o caso do pacote de celular).

### Notetags (campo **Nota** do evento)

| Tag | Efeito |
|-----|--------|
| `<sync>` | NPC sincronizado: movimento igual para todos os jogadores do mapa |
| `<monster>` | Monstro: sincroniza o movimento **e** controla quem luta e o renascimento |
| `<respawn:60>` | (opcional, com `<monster>`) segundos para renascer. **Padrão: 30** |

**Como funciona a sincronização de NPCs:** em cada mapa, um jogador é o **regente**; o jogo dele move os eventos `<sync>` normalmente e o servidor repassa as posições (no máximo ~11 vezes por segundo, só o que mudou). Os demais apenas copiam os passos. Se o regente entrar em batalha, minimizar a janela, sair ou trocar de mapa, o comando passa a outro jogador. Quem chega num mapa vazio vira o regente.

### Como montar um monstro
1. Crie um evento que inicia uma batalha com **Processamento de Batalha**.
2. Coloque `<monster>` (e, se quiser, `<respawn:60>`) na **Nota** do evento.
3. Ponha **Apagar Evento** **dentro** do ramo **"Se vencer"** da batalha.
4. Ao vencer, o monstro some para todos e renasce no tempo definido.

Estados (controlados pelo servidor): livre (`idle`), alguém lutando (`fight`), derrotado (`dead`). Em luta ou derrotado, fica parado em todas as telas. Ao renascer, volta ao ponto inicial com os **interruptores locais A–D zerados** (esses interruptores são controlados pelo servidor nos monstros).

### Como jogar

**Fluxo:** Login → Seleção de personagem (3 slots) → Jogo.

1. **Login:** usuário (até 16) e senha → **Entrar**, ou **Criar conta**.
2. **Seleção:** em slot vazio, **Criar personagem**: nome (3 a 16), classe com ◀ ▶, **Criar**.
3. **Jogo:** a conta serve só para entrar; o nome mostrado é o do personagem.
4. **Chat:** `T`, o botão **💬** ou **Menu → Chat** abre; `Enter` ou **Enviar** envia; `Esc` ou tocar fora cancela (120 caracteres). Fechado, mostra só as mensagens dos últimos 12 s; aberto, todas (últimas 50). O chat fica no canto superior esquerdo da tela do jogo.
5. **Trocar de personagem:** menu → **"Trocar personagem"** (salva antes de sair).
6. **Celular — controle na tela:** o botão **🎮** (canto superior direito do jogo) liga/desliga o D-pad. Ligado: setas embaixo à esquerda, **OK** (confirmar/falar com NPC) e **MENU** (abrir menu/voltar) embaixo à direita; **tocar no mapa deixa de mover o personagem ou ativar eventos**. Desligado: volta ao toque normal do RPG Maker. A escolha fica guardada no aparelho (`localStorage`, chave `mp_dpad`). Os botões funcionam também em menus e batalhas e aceitam vários dedos ao mesmo tempo.

**Só com o controle (ex.: D-pad do MaldiVes):**
- Nas telas de login e criação, as setas escolhem o campo ou botão (contorno amarelo) e **OK** aciona.
- **OK** em um campo abre o teclado do jogo. **Cancelar** apaga; com o campo vazio, fecha o teclado.
- Na lista de personagens, ◀ ▶ escolhem o slot e **OK** entra ou cria.
- No mapa, abra o menu e escolha **Chat**: o chat abre com o teclado do jogo.

### Salvamento
- Automático **a cada 30 s** e ~2 s depois de entrar em um mapa.
- Só em momento calmo: sem batalha, sem evento rodando, sem mensagem na tela, e não como ajudante.
- **Nunca grava personagem com o grupo todo morto.**
- Ao trocar de personagem o salvamento é forçado. O evento "Abrir tela de salvar" não faz nada online.

---

## 10. ⚔️ Batalha em grupo

- **Anfitrião:** quem luta com o monstro (a batalha roda no jogo dele).
- **Ajudante:** quem entra depois (até 3 ajudantes).

**Fluxo**
1. Você encosta num monstro que um amigo já está enfrentando → o jogo oferece **"pedir para ajudar"**.
2. O anfitrião recebe o pedido (20 s para responder) e aceita ou recusa.
3. Aceitando, seu personagem entra no grupo dele.
4. Você **vê a batalha animada**: o anfitrião transmite quadros JPEG (sem o som dos efeitos; toca a música de batalha).
5. Os comandos (**Atacar, Habilidades, Defender**) aparecem só na sua vez; o turno espera os ajudantes escolherem.

**Regras**
- O ajudante recebe **EXP** no fim. **Ouro e itens** ficam com quem iniciou a luta.
- **Itens não podem ser usados por ajudantes.**
- Como ajudante, o personagem fica parado no mapa e o menu fica desativado.
- Erros na batalha em grupo nunca derrubam uma batalha normal.
- Em rede lenta, quadros são descartados em vez de acumular atraso.

**Desempenho:** reduza `CoopFps`, `CoopScale` e `CoopQuality` para economizar internet.

---

## 11. 🧱 O gerador do painel (`GERAR_EXE_PAINEL.bat`)

Dê dois cliques e ele cuida de tudo em **6 etapas**:

| Etapa | O que faz | Se falhar |
|-------|-----------|-----------|
| 1/6 | Procura o Python (`python` ou `py -3`) e confere o **tkinter** | Instale o Python marcando "Add Python to PATH" e "tcl/tk and IDLE" |
| 2/6 | Instala o **PyInstaller** (`pip install --upgrade pyinstaller`) | Verifique a internet |
| 3/6 | Confere o **Node.js** e exige versão **22+** | Instale a versão LTS em nodejs.org |
| 4/6 | Localiza a pasta do servidor (`..\Servidor` ou `Servidor`) ou pede o caminho | Informe a pasta onde está o `server.js` |
| 5/6 | Roda `npm install` na pasta do servidor | Verifique a internet e se existe `package.json` |
| 6/6 | Gera `dist\PainelServidor.exe` com o PyInstaller (`--onefile --noconsole`, com `icone.ico` e `icone_64.png` embutidos) | Veja a mensagem de erro rolando a tela para cima |

**Arquivos necessários na pasta do painel:** `painel_servidor.py`, `icone.ico` e `icone_64.png`.

**Dicas**
- O `.exe` procura a pasta do servidor sozinho. Se você o mover para longe, escolha a pasta em **Configurações**.
- Se o ícone do `.exe` parecer o antigo, é o cache do Windows: copie o `.exe` para outro lugar ou reinicie o Explorador.
- Os arquivos de configuração, log e a pasta `pacotes` ficam **ao lado do `.exe`**.

---

## 12. 🔒 Segurança

- Senhas guardadas só como *hash* `scrypt` com sal; o painel **nunca lê** senhas nem salvamentos.
- O painel lê o banco em **modo somente leitura**.
- O servidor **não entrega** `.db`, `.log`, `.rpgproject` nem caminhos ocultos (`.git`, `.env`), e recusa servir uma pasta de jogo que contenha o servidor.
- Limite de tentativas de login/registro e limite de velocidade no chat.
- ⚠️ **O link público é aberto a quem o receber**, e qualquer pessoa com ele pode criar conta. Compartilhe só com quem confia.
- ⚠️ **O endereço fixo (Tailscale Funnel) é público e permanente**: além de ser o endereço do pacote do celular, **qualquer pessoa que descobrir o endereço pode abrir o jogo no navegador e criar conta**. Não divulgue; use **Parar** (ou feche o painel) quando não estiver jogando.
- ⚠️ O túnel e o Funnel expõem o **seu computador** como servidor enquanto estiverem no ar; mantenha o Windows atualizado.
- O endereço `/__mp/build` revela apenas a versão (hash curto) do jogo e do protocolo; não expõe arquivos.
- O pacote do celular contém **o jogo inteiro** e o endereço do servidor: envie só a quem você confia.
- O servidor aceita conexões de qualquer origem (CORS `*`), necessário para o jogo funcionar em vários endereços (e dentro de aplicativos de celular).

---

## 13. 🔌 Protocolo cliente ↔ servidor

Referência para quem modifica o plugin ou o servidor. Eventos com *callback* respondem `{ ok, error, ... }`.

### Cliente → Servidor

| Evento | Dados | Resposta | Quando |
|--------|-------|:--------:|--------|
| `register` / `login` | `{ username, password, proto, build }` (`proto` = protocolo do plugin; `build` = `BuildStamp` do pacote, vazio fora do celular) | `register`: `{ ok, error? }` · `login`: `{ ok, username?, build?, protocol?, error? }` | Tela de login (timeout 8 s) |
| `logout` | — | — | Sair da conta |
| `chars:list` | `{}` | `{ ok, max, chars: [{ id, name, actorId, level, mapName }] }` | Lista os personagens |
| `chars:create` | `{ name, actorId }` | `{ ok, error? }` | Cria personagem |
| `chars:delete` | `{ id }` | `{ ok, error? }` | Exclui personagem |
| `enter` | `{ charId }` | `{ ok, history, char: { id, name, actorId, level, mapId, x, y, dir, save } }` | Entra no mundo |
| `chars:leave` | — | — | Volta à seleção |
| `char:save` | `{ save, level, mapName }` | — | Salvamento (`save` com prefixo `Z:` = LZString base64) |
| `state` | `{ mapId, mapName, x, y, d, cn, ci, ms }` | — | Posição/aparência (só quando muda) |
| `chat` | `{ text }` | — | Mensagem de chat |
| `battle` | `{ on }` | — | Entrou/saiu de batalha |
| `npc:state` | `{ list: [{ i, x, y, d, s }] }` | — | O regente envia o que mudou |
| `npc:need` | — | — | Pede a posição atual dos NPCs |
| `npc:yield` | — | — | O regente passa o comando |
| `monster:claim` | `{ eventId }` | `{ ok, error?, help?, host? }` (5 s) | Reserva o monstro |
| `monster:end` | `{ eventId, result, respawn }` | — | Fim da luta (0 venceu, 1 fugiu, 2 perdeu) |
| `coop:request` | `{ eventId, snapshot }` | `{ ok, error? }` (8 s) | Pede para ajudar |
| `coop:answer` | `{ reqId, accept }` | — | Anfitrião responde |
| `coop:host` | `{ kind, data, to? }` | — | Anfitrião → ajudantes |
| `coop:guest` | `{ kind: 'cmd', data: { t, id, target } }` | — | Comando do ajudante |
| `coop:frame` | `ArrayBuffer` (JPEG) | — | Quadro de vídeo (volátil) |
| `coop:leave` | — | — | Ajudante sai |

**Regras do login:** se `proto` for menor que `MIN_PROTOCOL` do servidor, o login é recusado ("Seu jogo está muito desatualizado. Peça o pacote novo ao administrador."). O plugin compara o `build` recebido com o seu `BuildStamp`: se ambos existem e são diferentes, marca `MP.outdated = true`.

### Servidor → Cliente

| Evento | Dados | Efeito |
|--------|-------|--------|
| `players` | `{ mapId, list, auth, npcs, monsters }` | Ao entrar no mapa: jogadores, se é o regente, NPCs e monstros |
| `playerState` | `{ id, name, mapId, x, y, d, cn, ci, ms, b }` | Atualiza jogador remoto |
| `playerLeft` | `id` | Remove jogador remoto |
| `playerBattle` | `{ id, on }` | Ícone de batalha |
| `npcState` | `{ mapId, list, teleport? }` | Posições dos NPCs |
| `authority` | `{ mapId, auth }` | Virou (ou deixou de ser) o regente |
| `monsterState` | `{ mapId, list: [{ i, st, who, ms }] }` | Estado dos monstros (`idle`/`fight`/`dead`) |
| `chat` | `{ from, text, t }` | Mensagem de jogador |
| `chatSys` | `{ text }` | Aviso do sistema (ex.: limite de velocidade) |
| `coop:ask` / `coop:askClosed` | `{ reqId, from }` / `{ reqId }` | Pedido de ajuda ao anfitrião |
| `coop:accepted` / `coop:denied` | `{ host }` / `{ error }` | Resposta ao ajudante |
| `coop:frame` | `ArrayBuffer` | Quadro de vídeo |
| `coop:msg` | `{ kind, from?, data }` | Mensagens da batalha em grupo (`join`, `left`, `end`, estado, turno, log…) |

### HTTP (servidor → painel)
`GET /__mp/build` → `{ "build": "<hash de 10 caracteres>", "protocol": 1 }` (sem cache; exige `GAME_DIR`).

### Servidor → Painel (saída padrão)
Linhas `@@EVT {json}`: `ready` (`port`, `web`), `online` (`players`), `register` (`username`), `character` (`name`, `account`). Entrada padrão: `stop` desliga o servidor.

---

## 14. 🗺️ Mapa do código

### `MultiplayerBeta.js`

| Bloco | Funções / classes principais |
|-------|------------------------------|
| Conexão | `resolveServerUrl` (prioridade para o endereço guardado no aparelho), `MP.connect`, `MP.init`, `MP.logout`, `MP.leaveWorld` |
| Versão | constantes `PROTOCOL` e `BUILD`, `MP.outdated` (definido no login em `Scene_Login.submit`; usado em `Scene_CharSelect.buildBox` e `enter`) |
| Salvamento | `MP.canSave`, `MP.saveNow`, `MP.enterWorld` |
| Toque próprio | `uiAt`, `near`, `pressStart`, `pressEnd`, `activate`, `canvasToClient`, `listen`, ouvintes em `window`, hooks em `TouchInput._onTrigger/_onRelease/_onCancel`, `MP.diagUpdate` |
| Teclado do jogo | `KB_PAGES`, `MP.kbOpen`, `kbClose`, `kbRender`, `kbType`, `kbDone`, `kbKeys`, `kbMark`, `kbButton` |
| Navegação por controle | `MP.navBox`, hook em `SceneManager.updateScene`, `Scene_CharSelect.update`, `updateKeys` |
| Elementos HTML | `el` (bloqueia a subida dos eventos até o RPG Maker: `SHIELD_EVENTS`, `stopEv`), `btn`, `protectKeys` |
| Controle na tela (D-pad) | `MP.dpadCreate`, `dpadDestroy`, `dpadLayout`, `dpadSet`, `dpadPress`, `dpadReleaseAll`, `dpadBind` (usa o toque próprio, `_mpHold`), hook `Scene_Map.processMapTouch` |
| Chat | `MP.chatCreate` (cria o D-pad junto), `chatDestroy`, `chatLayout`, `chatRefresh`, `chatAdd`, `chatOpenInput`, `chatClose`, `Scene_Menu.commandMPChat` |
| NPCs | `MP.becomeAuth`, `applyNpcs`, `sendNpcs`, `Game_Event.mpIsSync`, `mpFollowing`, `mpStep` |
| Monstros | `Game_Event.mpIsMonster`, `mpRespawnSecs`, `mpFrozen`, `mpRevive`, `mpSetMState`, `MP.applyMonsters`, `MP.claimMonster`, hooks em `command301` e `BattleManager.endBattle` |
| Batalha em grupo (anfitrião) | `MP.coopHostSend`, `coopSnapshot`, `coopSendState`, `coopCaptureFrame`, `coopAdd`, `coopRemove`, `coopBuildCommands`, `coopAskCommands`, `coopCommand`, `coopHostEnd`, `coopHostPrompt` |
| Batalha em grupo (ajudante) | `MP.coopRequest`, `coopStart`, `coopClose`, `coopLeave`, `coopBuildOverlay`, `coopFrame`, `coopRender`, `coopShowTurn`, `coopPick`, `coopChooseTarget`, `coopSendCommand`, `coopFinish`, `coopGuestMsg`, `coopTick` |
| Jogadores remotos | `MP.applyState`, `MP.sendState`, `Game_RemotePlayer`, `Spriteset_Map.updateRemoteSprites` |
| Nome e ícone | `Sprite_Character.updateMPName`, `updateMPIcon`, `battleIconBitmap` |
| Cenas | `Scene_Login` (inclui `askServerUrl`), `Scene_CharSelect` (lista, criação, exclusão, aviso de versão) |
| Menu | `Window_MenuCommand.addSaveCommand`, `addOriginalCommands`, `Scene_Menu.commandMPChars`, `commandMPChat` |

*Removidos na v1.3:* `MP.touchBridge`, `bridgePoint`, `bridgeTarget`, `bridgeFire`.

### `server.js`

| Bloco | Funções / elementos principais |
|-------|-------------------------------|
| Entrega do jogo | `serveGame` (cache, gzip, `Range`, bloqueios, rota `/__mp/build`), `GAME_DIR`, `MIME`, `BLOCKED_EXT` |
| Versão do jogo | `PROTOCOL`, `MIN_PROTOCOL`, `computeBuild`, `getBuild`, `buildCache`, `BUILD_SKIP_DIRS`, `BUILD_SKIP_FILES`, `BUILD_SKIP_EXT` |
| Comunicação com o painel | `evt`, `snapshot` |
| Banco | `accounts`, `characters`, consultas `q` e `qc`, `hashPassword`, `persistPos` |
| Estado em memória | `players`, `onlineAccounts`, `mapAuth`, `mapNpcs`, `monsters`, `coop`, `coopAsks`, `chatHistory` |
| NPCs / regente | `handOverAuthority`, `clearMapIfEmpty`, eventos `npc:*`, `authority` |
| Monstros | `monsterList`, `setMonster`, `broadcastMonsters`, `freeMonstersOf`, eventos `monster:*` |
| Batalha em grupo | `setBattle`, `coopOf`, `coopGuestLeft`, `coopHostGone`, eventos `coop:*` |
| Contas e personagens | eventos `register`, `login` (confere `proto`, devolve `build`/`protocol`), `logout`, `chars:*`, `enter`, `char:save` |
| Mundo | eventos `state`, `chat`, `battle`, `disconnect`, `leaveWorld` |
| Ciclo de vida | `httpServer.listen`, `shutdown`, leitura de `stop` pela entrada padrão |

### `painel_servidor.py`

| Bloco | Funções / classes principais |
|-------|------------------------------|
| Configuração | `load_config`, `save_config`, `DEFAULT_CONFIG` (inclui `fixed_url`), `find_server_dir`, `valid_game`, `has_server`, `node_version` |
| Banco (somente leitura) | `read_accounts`, `read_characters` |
| Servidor | `ServerManager` (`start`, `stop`, `stop_sync`, `kill`) |
| Publicação | `TunnelManager`, `download_cloudflared`, `find_cloudflared`, `start_publish`, `stop_publish` |
| Pacote do celular | `PackageError`, `PKG_EXCLUDE_DIRS/FILES/EXT`, `PKG_STORED_EXT`, `PKG_TOP`, `patch_plugins_js`, `package_readme`, `build_package`, `fetch_build`; interface: `generate_package`, `open_packages`, `update_mobile_ui` |
| Endereço fixo (Tailscale) | `TailscaleError`, `find_tailscale`, `run_cmd`, `tailscale_enable`, `tailscale_reset`; interface: `enable_tailscale`, `disable_tailscale`, `save_fixed_url` |
| Interface | `App`: `build_ui`, `build_publish`, `build_mobile`, `build_settings`, `render_players`, `render_accounts`, `render_characters`, `update_ui` |
| Eventos | `poll`, `on_line`, `on_event`, `on_exit`, `on_tunnel_item` (também trata `pkg`, `pkg_ok`, `pkg_err`, `ts_ok`, `ts_err`, `ts_off`) |

---

## 15. 🔧 Alterações no núcleo do RPG Maker

Útil para checar **conflitos com outros plugins**.

- `SceneManager.goto`: `Scene_Title` vira `Scene_Login`.
- `Window_MenuCommand.addSaveCommand`: vira "Trocar personagem".
- `Window_MenuCommand.addOriginalCommands` *(v1.3)*: adiciona o comando **Chat**.
- `Game_Interpreter.command352` (abrir tela de salvar): não faz nada.
- `Game_Interpreter.command301` (processamento de batalha): reserva o monstro no servidor antes.
- `BattleManager.endBattle`, `startTurn`, `startInput`, `endAction`: avisam o servidor e coordenam ajudantes.
- `Game_Party.allMembers`, `Game_Actor.isAutoBattle`, `Game_Action.setSubject/subject`: incluem ajudantes.
- `Window_BattleLog.addText`: repassa o relato aos ajudantes.
- `Graphics.render`: captura quadros quando há ajudantes.
- `Game_Player.canMove`, `Scene_Map.isMenuEnabled`: bloqueados enquanto é ajudante.
- `Game_Map.setup`, `Scene_Map.start/update`, `Scene_Battle.create/terminate`, `Spriteset_Map`, `Sprite_Character`, `Game_Event.update`: sincronização, salvamento e sprites remotos.
- O chat (campo de texto e botões 💬, Enviar e ⌨) é feito com elementos HTML sobre a tela do jogo e usa `Input.clear()` ao abrir.
- `SceneManager.updateScene` *(v1.3)*: controla o teclado do jogo (e limpa o `Input` enquanto ele está aberto).
- `TouchInput._onTrigger/_onRelease/_onCancel` *(v1.3)*: um toque sobre um elemento do plugin não chega ao jogo.
- Ouvintes de `touch`, `pointer`, `mouse`, `click` e `keydown` em `window`, na fase de captura *(v1.3)*.
- `Scene_Map.processMapTouch` *(v1.1)*: não faz nada enquanto o controle na tela (D-pad) está ligado.
- O D-pad escreve direto em `Input._currentState` (`up`, `down`, `left`, `right`, `ok`, `escape`), como se fossem teclas; é um detalhe interno do `rpg_core.js` do MV.

---

## 16. ⚠️ Limitações conhecidas

- Plugin **v1.3**, ainda sem testes em todos os aparelhos; para **RPG Maker MV** (não testado em MZ).
- **A v1.3 ainda precisa ser confirmada em aparelho real** (Chrome, Edge e MaldiVes).
- Painel e gerador são para **Windows**.
- O link público (Cloudflare) **muda** a cada publicação e exige o PC ligado.
- O **Tailscale Funnel** é um recurso em **beta**, com limite de banda não divulgado pelo Tailscale; a batalha em grupo (vídeo) pode ser afetada. O PC precisa ficar ligado, com servidor e Funnel ativos.
- O botão **Parar** do Tailscale só fica ativo na sessão do painel que ativou o Funnel. Se o painel fechar de forma abrupta, o Funnel pode continuar ligado (use `tailscale funnel reset` no CMD).
- O jogo do celular foi pensado para **Android + MaldiVes**. O celular precisa de internet (o cliente de rede é baixado do servidor a cada abertura).
- Se o aplicativo não entregar o toque ao jogo por nenhum caminho, os botões 💬 e 🎮 não respondem: use o controle do aplicativo e **Menu → Chat**.
- Se o aplicativo entregar o toque só ao `TouchInput` do RPG Maker, há apenas **um dedo** por vez.
- Com o controle, a **exclusão de personagem** continua só por toque/clique.
- O **controle na tela** é fixo (tamanho automático, posições padrão, sem arrastar) e usa só os botões setas, OK e MENU. Ele não aparece nas telas de login/seleção.
- O aviso de **versão desatualizada** só considera `data/` e `js/` (imagens e áudios não contam) e depende do cache de 20 s do servidor.
- Sem código de convite: quem tem o link ou o endereço fixo pode criar conta.
- Jogadores remotos **atravessam** objetos e eventos.
- O ajudante **não ouve os efeitos sonoros** da batalha (só a música), **não usa itens** e não recebe ouro/itens.
- Um jogador por vez luta com cada monstro.
- Interruptores locais A–D dos monstros são controlados pelo servidor.
- A batalha em grupo consome internet (vídeo).
- Todo o estado de monstros, NPCs e batalhas fica **em memória**: ao reiniciar o servidor, é zerado (contas, personagens e salvamentos continuam no banco).

---

## 17. 🛠️ Solução de problemas

### Painel e servidor

**"Pasta do servidor não encontrada"**
Aba **Configurações** → **Procurar...** e escolha a pasta com `server.js`, depois **SALVAR**.

**"Node.js não encontrado" / "seu Node.js é muito antigo"**
Instale a versão **LTS (22 ou mais nova)** em nodejs.org e reabra o painel.

**O servidor para logo ao ligar ("O servidor parou (código N)")**
Leia as mensagens em vermelho no **Log**. Causas comuns: `socket.io` não instalado (rode `npm install` na pasta do servidor), Node antigo, ou porta ocupada.

**"A porta 3000 já está em uso"**
Outro servidor está aberto. Feche-o ou troque a porta em **Configurações**.

**O botão LIGAR SERVIDOR está cinza**
Falta a pasta do servidor ou o Node.js (veja a linha vermelha no topo).

**ABRIR NO NAVEGADOR está cinza**
O servidor precisa estar ONLINE **e** a **pasta do jogo** configurada.

**"Pasta do jogo inválida"**
Escolha a pasta com `index.html` e `js/rpg_core.js` (projeto do RPG Maker ou jogo exportado para Web) e que **não contenha** a pasta do servidor.

**Mudei as configurações e nada mudou**
Desligue e ligue o servidor para aplicar.

### Publicação online

**"Ligue o servidor primeiro" / "Escolha a Pasta do jogo"**
A publicação exige servidor ONLINE e pasta do jogo configurada.

**O link demora ou não aparece**
Verifique a internet e tente de novo (o painel desiste após 45 s).

**Falha ao baixar o `cloudflared`**
Baixe manualmente em github.com/cloudflare/cloudflared/releases e salve como `cloudflared.exe` ao lado do painel.

**O link parou de funcionar**
O túnel caiu, a publicação foi parada ou o servidor foi desligado. Publique de novo (o link novo será diferente).

### Celular, Tailscale e pacote

**"O Tailscale (gratuito) não foi encontrado neste computador"**
Instale em tailscale.com/download, entre na conta e clique de novo em **Ativar com Tailscale**.

**"O Tailscale não está conectado (estado: ...)"**
Abra o programa Tailscale e faça login.

**"O Tailscale não informou o nome deste computador"**
Ative o **MagicDNS** no painel de administração do Tailscale.

**"Falta liberar o Funnel (e o HTTPS) na sua conta Tailscale"**
Aceite abrir a página que o painel oferece, libere o HTTPS e o Funnel e clique de novo em **Ativar com Tailscale**.

**"Ligue o servidor primeiro" ao ativar o Tailscale ou gerar o pacote**
As duas ações exigem o servidor ONLINE.

**"Escolha a Pasta do jogo..." ao gerar o pacote**
Configure em **Configurações** a pasta do **projeto do RPG Maker** (não a de outra cópia/versão do jogo).

**"Não consegui falar com o servidor" / "O servidor não informou a versão do jogo"**
Servidor desligado, ou a pasta do jogo não está configurada/válida. Corrija em **Configurações** e reinicie o servidor.

**"O plugin MultiplayerBeta não está na lista de plugins" / "está desligado (OFF)"**
No RPG Maker, Gerenciador de Plugins: adicione e ative o `MultiplayerBeta`, salve o projeto e gere o pacote de novo.

**Pacote gerado logo depois de editar o jogo já abre com aviso de "desatualizado"**
O servidor guarda a versão por 20 s. Espere ~30 s após salvar no editor e gere de novo.

**O celular mostra o aviso amarelo de versão nova**
O jogo mudou (`data/` ou `js/`) depois do pacote. Gere e envie um pacote novo. Se o aviso aparece "sem motivo", confira se a pasta do jogo configurada no painel é a mesma do projeto usado no servidor.

**No MaldiVes (Android) o teclado não abre, ou o 💬 e o 🎮 não respondem ao toque**
Atualize o plugin para a v1.3, gere um **pacote novo** e apague o antigo do celular. Se o teclado do aparelho não abrir, toque em **⌨** (ou mude **Teclado do jogo** para `always`). Sem toque, use as setas e **OK**. Se ainda falhar, ligue o **Modo diagnóstico**, toque 3 vezes no 💬 e anote os contadores: `touch`, `pointer`, `mouse` e `jogo` parados em 0 indicam que o aplicativo não está entregando o toque ao jogo.

**O personagem não anda no celular quando toco no mapa**
O controle na tela (🎮) está ligado: use as setas. Para voltar a andar por toque, toque no 🎮 para desligar.

**O botão Enviar do chat não envia no celular**
Atualize o plugin e o pacote.

**O endereço fixo mudou / não funciona mais**
Na tela de login do celular, toque em **(alterar)** ao lado de "Servidor" e informe o endereço novo.

### Gerador (`.bat`)

**"ERRO: faltam os arquivos icone.ico e icone_64.png"**
Coloque os dois na mesma pasta do `painel_servidor.py`.

**"ERRO ao instalar os componentes do servidor"**
Confira a internet e se a pasta do servidor tem `package.json` (`npm init -y` e `npm install socket.io`).

**"tkinter não encontrado"**
Reinstale o Python deixando marcada a opção **"tcl/tk and IDLE"**.

### No jogo

**"Sem conexão com o servidor" / tela de login sem resposta**
Confirme que o servidor está ONLINE e a **URL do servidor** do plugin está certa. No console do jogo (F8 no Playtest ou F12 no navegador) procure mensagens `[MP]`. *"Não consegui carregar o cliente do servidor"* indica que o endereço não responde.

**"O servidor não respondeu. Tente de novo."**
O servidor demorou mais de 8 s. Verifique a rede e o log do painel.

**"Seu jogo está muito desatualizado. Peça o pacote novo ao administrador."**
O servidor está com `MIN_PROTOCOL` maior que o do jogo. Gere um pacote novo (e use o plugin atualizado).

**"Usuário: 3 a 16 letras, números ou _ (sem espaços)."** / **"A senha precisa ter de 6 a 64 caracteres."**
Regras de criação de conta (seção 8).

**"Esta conta já está online."**
A conta já tem uma sessão aberta (ou a anterior ainda não foi encerrada pelo servidor).

**"Nenhuma classe disponível. Cadastre atores no Banco de Dados do RPG Maker."**
Cadastre ao menos um ator **com nome**.

**"Esse nome de personagem já existe." / "Esse nome é reservado."**
Escolha outro nome.

**O personagem não salva**
Só salva em momento calmo (sem batalha/evento/mensagem) e nunca com o grupo todo morto.

**Monstro "ocupado" / não consigo lutar**
Outro jogador está lutando; escolha **pedir para ajudar** ou espere renascer.

**Monstro não some depois de vencer**
Coloque **Apagar Evento** dentro do ramo **"Se vencer"**.

**A batalha em grupo está travando**
Reduza `CoopFps`, `CoopScale` e `CoopQuality`, ou desligue `CoopBattle`.

---

## 18. 📤 Subindo para o GitHub (`.gitignore`)

**Não suba** contas, salvamentos, logs, configurações pessoais, pacotes gerados nem dependências. Crie um arquivo `.gitignore` na raiz do repositório com:

```gitignore
# Banco de dados com contas e personagens
data.db
data.db-*
*.db

# Dependências e arquivos gerados
node_modules/
build/
dist/
__pycache__/
*.spec

# Configurações pessoais e logs do painel
painel_config.json
painel_erro.log
servidor.log
cloudflared.exe

# Pacotes do jogo para celular (contêm o jogo inteiro e o seu endereço de servidor)
pacotes/
```

> Atenção: se o jogo (pasta `Jogo`) estiver no mesmo repositório, não inclua arquivos pessoais do projeto do RPG Maker que você não queira publicar. O `painel_config.json` agora guarda também o seu **endereço fixo** (`fixed_url`): não o publique. Os arquivos `icone.ico` e `icone_64.png` **devem** ser incluídos, pois o gerador depende deles.

---

## 19. 📋 Changelog

### Plugin — v1.3
- **Toque refeito:** a v1.2 dependia do `click` do navegador, e a ponte de toque se desligava sempre que o HTML recebia um evento, mesmo sem gerar clique (causa provável da falha no MaldiVes, ainda não confirmada). Agora o plugin detecta o toque por `touch`, `pointer`, mouse e `TouchInput` e aciona o elemento uma única vez.
- **Teclado do jogo:** botão **⌨** e novo parâmetro `OnScreenKeyboard`.
- **Uso só com o controle:** login, endereço do servidor e criação de personagem navegáveis com setas e **OK**.
- **Chat no menu do jogo**, para abrir o chat sem toque.
- **Modo diagnóstico:** novos contadores (`touch`, `pointer`, `mouse`, `jogo`, `teclas`, `acertos`).
- Autor no cabeçalho do plugin corrigido para Matheus Henrique.
- Verificação: sintaxe e simulação dos caminhos de toque em Node. **Falta testar no Android (Chrome, Edge e MaldiVes).**
- Servidor e painel: sem mudanças (v1.1 e V1.2.0).

### Plugin — v1.2
- **Ponte de toque (para o MaldiVes):** no teste em Android, Chrome e Edge passaram a funcionar com a v1.1, mas o MaldiVes continuou sem responder ao toque nas caixas do plugin. Como esse aplicativo parece entregar o toque só ao RPG Maker, o plugin agora lê o `TouchInput` a cada quadro, descobre qual elemento HTML está sob o dedo e aciona esse elemento (foco do campo, botões, cartões e D-pad), limpando o toque para o jogo não reagir a ele.
- **Teclado/controle na seleção de personagem:** ◀ ▶ escolhem o slot, **OK** entra ou cria o personagem; na criação, ◀ ▶ (ou ↑ ↓ no campo do nome) trocam a classe, **OK** cria e **Cancelar** volta. Assim dá para escolher o personagem com os controles virtuais do próprio aplicativo.
- **Modo diagnóstico:** novo parâmetro `Diagnostics` (padrão desligado), com contadores no topo da tela para ver o que o aparelho entrega ao jogo.
- Por quê: o MaldiVes é um interpretador próprio de jogos MV/MZ cuja forma de entregar o toque não é documentada; a ponte e o teclado cobrem os dois caminhos prováveis. **Ainda precisa ser confirmado no aparelho.**
- Servidor e painel: sem mudanças (v1.1 e V1.2.0).

### Plugin — v1.1
- **Toque no celular corrigido:** o RPG Maker MV cancelava o comportamento normal de todo toque sobre a tela do jogo, o que impedia focar os campos de login (teclado virtual não subia) e clicar nos cartões de personagem. Agora cada elemento HTML do plugin impede que esses eventos cheguem ao RPG Maker, e tocar num campo de texto o foca explicitamente.
- **Botão Enviar do chat:** passa a enviar ao soltar o dedo (`touchend`). Antes o cancelamento do `touchstart` podia impedir o clique em aparelhos reais.
- **Controle na tela (D-pad):** botão 🎮 liga/desliga setas, **OK** e **MENU**; com ele ligado, o toque no mapa não move o personagem (hook em `Scene_Map.processMapTouch`). Escolha guardada no aparelho (`mp_dpad`).
- Por quê: o teste em Android (Chrome, Edge e MaldiVes) mostrou que login e seleção de personagem não respondiam ao toque, e o toque no mapa atrapalhava quem quer jogar com botões.
- Pendente de teste em aparelho real: o servidor e o painel não mudaram (continuam v1.1 e V1.2.0).

### Plugin — v1.0
- **Chat no celular:** botão 💬 sempre visível (abre/fecha o chat) e botão **Enviar**, que funcionam com o teclado virtual; tocar fora fecha o chat sem enviar. `T`, `Enter` e `Esc` continuam funcionando no computador.
- **Trocar o servidor no aparelho:** na tela de login de um jogo de pacote aparece "Servidor: ... (alterar)"; o endereço digitado é guardado no aparelho (`localStorage`, `mp_server_url`) e tem prioridade sobre o parâmetro `ServerURL`. Há "Voltar ao padrão".
- **Aviso de versão desatualizada:** novo parâmetro `BuildStamp` (preenchido pelo painel ao gerar o pacote). O login envia `proto` e `build`; se o `build` do servidor for diferente do do pacote, a seleção de personagem mostra um aviso amarelo e o chat avisa ao entrar.
- Por quê: permitir jogar pelo celular (app MaldiVes) com um pacote do jogo que não precisa ser regerado a cada mudança de endereço e que avisa quando fica velho.

### Painel do Servidor — V1.2.0
- Nova aba **Celular**: botão **Ativar com Tailscale** (endereço fixo `https://...ts.net` via Funnel, com tratamento de erros e link para liberar o Funnel), **Parar**, campo para colar um endereço fixo próprio e **Salvar**.
- Botão **GERAR PACOTE PARA CELULAR**: cria um `.zip` (pasta `pacotes/`) com o jogo e o endereço/versão gravados em `js/plugins.js` (sem alterar o projeto), deixando de fora arquivos do editor, saves e backups, mais um `LEIA-ME.txt`. O `.zip` é conferido depois de criado.
- Nova configuração `fixed_url` em `painel_config.json`. Ao fechar o painel, o Funnel ativado por ele é desligado.
- Por quê: ter um endereço permanente para o celular e remover o trabalho manual de editar arquivos para cada pacote.

### Servidor — v1.1
- Cálculo da **versão do jogo** (`computeBuild`/`getBuild`, cache de 20 s) com a mesma lista de exclusões do pacote do painel (corrige um erro em que um arquivo de backup contava na versão e todo celular aparecia como "desatualizado").
- Nova rota HTTP `GET /__mp/build` (usada pelo painel) e login devolvendo `build` e `protocol`; login confere o `proto` do jogo contra `MIN_PROTOCOL`.
- Novas variáveis de ambiente `MIN_PROTOCOL` e `BUILD_CACHE_MS`.

### Painel do Servidor — V1.1.0
Abas Jogadores Online, Log em Tempo Real, Contas Cadastradas, Personagens, Publicar Online e Configurações. Publicação com túnel Cloudflare (download automático do `cloudflared`, publicar automaticamente), pasta do jogo para navegador, ligar automaticamente ao abrir.

### Gerador do Painel — V1.0.0 *(texto do cabeçalho do `.bat`)*
Instalação de PyInstaller e dependências do servidor, verificação de Python/tkinter e Node.js 22+, geração do `PainelServidor.exe`.

### Servidor — v1.0
Contas com `scrypt`, 3 personagens por conta, salvamento no banco, regente de NPCs, monstros com renascimento, batalha em grupo com vídeo, publicação do jogo no navegador com cache e compressão, desligamento seguro.

### Plugin — v0.9
Login, seleção de personagem, jogadores no mapa, chat, salvamento no servidor, NPCs e monstros sincronizados, batalha em grupo com parâmetros de qualidade.

> [PREENCHER — histórico de versões anteriores, se houver]

---

## 20. 📄 Licença e autor

<div align="center">

<img src="assets/LoomingLight.png" alt="Looming Light Games" width="160"/>

</div>

**Autor:** Matheus Henrique
**Desenvolvedora:** Looming Light Games

**© 2026 Matheus Henrique — Looming Light Games. Todos os direitos reservados.**

Este repositório (plugin `MultiplayerBeta.js`, servidor `server.js`, painel `painel_servidor.py` e gerador `GERAR_EXE_PAINEL.bat`) é de propriedade do autor. Enquanto nenhuma licença de uso for publicada, **não é permitido copiar, modificar, redistribuir nem usar comercialmente** o código, a documentação, o nome "Looming Light Games" ou o logotipo do farol sem autorização por escrito do autor.

> Quando o projeto for aberto ao público, esta seção será substituída pela licença escolhida (por exemplo, MIT ou outra) e o arquivo `LICENSE` será adicionado ao repositório. O nome e o logotipo da Looming Light Games continuam reservados mesmo que o código passe a ter uma licença aberta.

**Contato:** [PREENCHER — e-mail ou perfil para contato (opcional)]

<div align="center">

⚡ **Looming Light Games** — *feito do zero, com paixão por jogos*

</div>
