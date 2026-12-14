# Atualiza o README.md do projeto para o plugin v1.3.
# Coloque este arquivo na mesma pasta do README.md e execute:  python atualizar_readme.py
import os, sys, shutil

pasta = os.path.dirname(os.path.abspath(__file__))
caminho = sys.argv[1] if len(sys.argv) > 1 else os.path.join(pasta, 'README.md')
texto = open(caminho, encoding='utf-8-sig').read()
if '### Plugin — v1.3' in texto:
    sys.exit('O README já está na v1.3. Nada foi alterado.')
L = texto.split('\n')
faltou = []

def achar(prefixo, de=0):
    for i in range(de, len(L)):
        if L[i].startswith(prefixo):
            return i
    faltou.append(prefixo)
    return None

def trocar(prefixo, *novas):
    i = achar(prefixo)
    if i is not None:
        L[i:i+1] = novas

def antes(prefixo, *novas):
    i = achar(prefixo)
    if i is not None:
        L[i:i] = novas

def depois(prefixo, *novas):
    i = achar(prefixo)
    if i is not None:
        L[i+1:i+1] = novas

i = achar('![Plugin](')
if i is not None:
    L[i] = L[i].replace('Plugin-v1.2', 'Plugin-v1.3')

# seção 9
trocar('| **Ponte de toque (MaldiVes)**',
 '| **Toque próprio (MaldiVes)** | O plugin detecta o toque por `touch`, `pointer`, mouse e `TouchInput`, sem depender do `click` do navegador |',
 '| **Teclado do jogo** | Teclado desenhado pelo plugin (botão ⌨ ou controle), para quando o teclado do aparelho não abre |',
 '| **Login e criação só com o controle** | Setas escolhem campo/botão, **OK** aciona; no teclado do jogo, **Cancelar** apaga |',
 '| **Chat pelo menu** | Menu do jogo → **Chat** (funciona só com o controle) |')
antes('| **Mostrar meu próprio nome**',
 '| **Teclado do jogo** (`OnScreenKeyboard`) | `auto` | `auto`: abre pelo botão ⌨ ou pelo controle. `always`: abre ao tocar no campo, no lugar do teclado do aparelho. `never`: desligado |')
trocar('| **Modo diagnóstico (só para testes)**',
 '| **Modo diagnóstico (só para testes)** (`Diagnostics`) | `false` | Mostra no topo da tela `touch`, `pointer`, `mouse`, `jogo`, `teclas` e `acertos` (toques que caíram num elemento do plugin). **Desligue** depois do teste |')
antes('### Salvamento',
 '**Só com o controle (MaldiVes):** setas escolhem o campo ou botão (contorno amarelo) e **OK** aciona. Em um campo, OK abre o teclado do jogo; **Cancelar** apaga e, com o campo vazio, fecha. No mapa, abra o menu e escolha **Chat**.',
 '')

# seção 14
trocar('| Ponte de toque |',
 '| Toque próprio | `uiAt`, `pressStart`, `pressEnd`, `activate`, ouvintes em `window`, hooks em `TouchInput._onTrigger/_onRelease/_onCancel`, `MP.diagUpdate` |',
 '| Teclado do jogo e navegação | `MP.kbOpen`, `kbClose`, `kbRender`, `kbType`, `kbDone`, `kbKeys`, `kbMark`, `kbButton`, `MP.navBox`, hook em `SceneManager.updateScene` |')
i = achar('| Controle na tela (D-pad) |')
if i is not None:
    L[i] = L[i].replace('`dpadBind`', '`dpadBind` (usa o toque próprio, `_mpHold`)')

# seção 15
trocar('- `SceneManager.updateScene` *(v1.2)*',
 '- `SceneManager.updateScene` *(v1.3)*: controla o teclado do jogo (e limpa o `Input` enquanto ele está aberto).',
 '- `TouchInput._onTrigger/_onRelease/_onCancel` *(v1.3)*: toque sobre um elemento do plugin não chega ao jogo.',
 '- `Window_MenuCommand.addOriginalCommands` *(v1.3)*: adiciona o comando **Chat**.')

# seção 16
trocar('- Plugin **v1.0**', '- Plugin **v1.3**, ainda sem testes em todos os aparelhos; para **RPG Maker MV** (não testado em MZ).')
trocar('- A **ponte de toque** só enxerga',
 '- Se o MaldiVes entregar o toque só por `TouchInput`, há apenas **um dedo** por vez. Se não entregar toque nenhum, o 💬 e o 🎮 não respondem: use o controle do aplicativo e **Menu → Chat**. **A v1.3 ainda precisa ser confirmada no aparelho.**')

# seção 17
i = achar('**No MaldiVes (Android) a tela de login')
j = achar('**O personagem não anda no celular')
if i is not None and j is not None:
    L[i:j] = ['**No MaldiVes (Android) a tela de login, o 💬 ou o 🎮 não respondem ao toque**',
     'Atualize para a v1.3, gere um **pacote novo** e apague o antigo do celular. Se o campo ganha foco mas o teclado não abre, toque em **⌨** (ou use o parâmetro **Teclado do jogo** = `always`). Sem toque, use as setas e OK. Se ainda falhar, ligue o **Modo diagnóstico**, toque 3 vezes no 💬 e anote os contadores: `touch`, `pointer`, `mouse` e `jogo` em 0 significam que o aplicativo não entrega o toque ao jogo.',
     '']

# changelog
antes('### Plugin — v1.2',
 '### Plugin — v1.3',
 '- **Toque refeito:** a ponte da v1.2 se desligava sempre que o HTML recebia um evento, mesmo sem gerar `click` (causa provável da falha no MaldiVes, ainda não confirmada). Agora o plugin detecta o toque por todos os caminhos e aciona o elemento uma única vez.',
 '- **Teclado do jogo** (botão ⌨, parâmetro `OnScreenKeyboard`).',
 '- **Login e criação de personagem só com o controle**; **Chat** no menu do jogo.',
 '- Autor no cabeçalho do plugin corrigido para Matheus Henrique.',
 '- Testado apenas com simulação dos caminhos de toque em Node; **falta testar no Android (Chrome, Edge e MaldiVes)**.',
 '- Servidor e painel: sem mudanças.',
 '')

if faltou:
    print('AVISO: não encontrei estes trechos (atualize à mão):')
    for f in faltou:
        print('  -', f)
shutil.copy(caminho, caminho + '.bak')
open(caminho, 'w', encoding='utf-8').write('\n'.join(L))
print('README atualizado. Cópia antiga em', caminho + '.bak')
