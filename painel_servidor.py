# -*- coding: utf-8 -*-
"""
PAINEL DO SERVIDOR - RPG Maker MV Online
Liga/desliga o servidor Node.js, mostra quem esta online, o log em tempo real
e as contas cadastradas (somente nome e data - nunca a senha).
"""
import atexit
import json
import os
import queue
import re
import shutil
import sqlite3
import subprocess
import sys
import threading
import time
import traceback
import urllib.error
import urllib.request
import webbrowser
import zipfile
from datetime import datetime, timezone
from pathlib import Path
import tkinter as tk
from tkinter import ttk, filedialog, messagebox

APP_TITLE = "PAINEL DO SERVIDOR"
VERSION = "V1.2.0"
NO_WINDOW = 0x08000000 if os.name == "nt" else 0  # nao abrir janela preta do node


def app_dir() -> Path:
    if getattr(sys, "frozen", False):
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parent


APP_DIR = app_dir()


def resource(name: str) -> str:
    """Caminho de um arquivo embutido (funciona no .exe e no .py)."""
    base = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))
    return str(base / name)


CONFIG_PATH = APP_DIR / "painel_config.json"
ERROR_LOG = APP_DIR / "painel_erro.log"
SERVER_LOG = APP_DIR / "servidor.log"

C = dict(
    bg="#070b14", panel="#0d1526", panel2="#111d36", line="#1c2d4f",
    text="#d7e3f4", muted="#6f84a8", accent="#00b4ff",
    green="#00e676", red="#ff1744", amber="#ffb300", cyan="#4dd0e1",
)
FONT = "Consolas"


def log_error(text: str) -> None:
    try:
        with open(ERROR_LOG, "a", encoding="utf-8") as f:
            f.write(f"[{datetime.now():%Y-%m-%d %H:%M:%S}]\n{text}\n\n")
    except Exception:
        pass


def _excepthook(exc_type, exc, tb):
    log_error("".join(traceback.format_exception(exc_type, exc, tb)))


sys.excepthook = _excepthook


# --------------------------------------------------------------------------
# Configuracao
# --------------------------------------------------------------------------
DEFAULT_CONFIG = {"server_dir": "", "game_dir": "", "port": 3000, "autostart": False,
                  "autopublish": False, "fixed_url": ""}


def load_config() -> dict:
    cfg = dict(DEFAULT_CONFIG)
    try:
        with open(CONFIG_PATH, "r", encoding="utf-8") as f:
            cfg.update(json.load(f))
    except Exception:
        pass
    return cfg


def save_config(cfg: dict) -> None:
    try:
        with open(CONFIG_PATH, "w", encoding="utf-8") as f:
            json.dump(cfg, f, indent=2, ensure_ascii=False)
    except Exception:
        log_error(traceback.format_exc())


def has_server(path) -> bool:
    return bool(path) and (Path(path) / "server.js").is_file()


def valid_game(path, server_dir: str = "") -> bool:
    """Pasta de um jogo do RPG Maker MV (index.html + js/rpg_core.js).
    Nunca aceita uma pasta que contenha a pasta do servidor (expoe o banco de dados)."""
    if not path:
        return False
    p = Path(path)
    if not ((p / "index.html").is_file() and (p / "js" / "rpg_core.js").is_file()):
        return False
    if server_dir:
        try:
            Path(server_dir).resolve().relative_to(p.resolve())
            return False  # a pasta do jogo contem o servidor
        except ValueError:
            pass
    return True


def find_server_dir(saved: str) -> str:
    """Procura a pasta que contem o server.js."""
    def ready(p) -> bool:  # tem server.js E o socket.io instalado
        return has_server(p) and (Path(p) / "node_modules" / "socket.io").is_dir()

    if ready(saved):
        return str(Path(saved))
    bases = [APP_DIR] + list(APP_DIR.parents)[:4]
    cands = []
    for base in bases:  # subpastas "Servidor" primeiro, a pasta solta por ultimo
        for name in ("Servidor", "servidor", "server", ""):
            cands.append(base / name if name else base)
    for cand in cands:
        if ready(cand):
            return str(cand)
    for cand in cands:
        if has_server(cand):
            return str(cand)
    return str(Path(saved)) if has_server(saved) else ""


def node_version():
    node = shutil.which("node")
    if not node:
        return None
    try:
        r = subprocess.run([node, "--version"], capture_output=True, text=True,
                           timeout=5, creationflags=NO_WINDOW)
        return r.stdout.strip() or None
    except Exception:
        return None


def read_accounts(db_path: Path):
    """Le SOMENTE id, usuario e data de criacao. A senha nunca e lida."""
    if not db_path.is_file():
        return None
    try:
        uri = db_path.resolve().as_uri() + "?mode=ro"
        con = sqlite3.connect(uri, uri=True, timeout=2)
        try:
            rows = con.execute(
                "SELECT id, username, created_at FROM accounts ORDER BY id"
            ).fetchall()
        finally:
            con.close()
        return rows
    except Exception:
        log_error(traceback.format_exc())
        return []


def read_characters(db_path: Path):
    """Le a lista de personagens (nunca o campo de salvamento nem senhas)."""
    if not db_path.is_file():
        return None
    try:
        uri = db_path.resolve().as_uri() + "?mode=ro"
        con = sqlite3.connect(uri, uri=True, timeout=2)
        try:
            return con.execute(
                "SELECT c.id, c.name, a.username, c.actor_id, c.level, c.map_name, c.updated_at "
                "FROM characters c JOIN accounts a ON a.id = c.account_id ORDER BY c.id"
            ).fetchall()
        finally:
            con.close()
    except Exception:
        return []  # tabela ainda nao existe (servidor antigo)


def fmt_date(value: str) -> str:
    try:
        dt = datetime.strptime(value, "%Y-%m-%d %H:%M:%S").replace(tzinfo=timezone.utc)
        return dt.astimezone().strftime("%d/%m/%Y %H:%M")
    except Exception:
        return str(value or "-")


# --------------------------------------------------------------------------
# Controle do processo do servidor (node server.js)
# --------------------------------------------------------------------------
class ServerManager:
    def __init__(self, q: queue.Queue):
        self.q = q
        self.proc = None

    def running(self) -> bool:
        return self.proc is not None and self.proc.poll() is None

    def start(self, server_dir: str, port: int, game_dir: str = "") -> None:
        node = shutil.which("node")
        if not node:
            raise RuntimeError("Node.js nao encontrado.")
        env = os.environ.copy()
        env["PORT"] = str(port)
        env["PAINEL"] = "1"
        if game_dir:
            env["GAME_DIR"] = game_dir
        self.proc = subprocess.Popen(
            [node, "--no-warnings", "server.js"],
            cwd=server_dir, env=env,
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
            text=True, encoding="utf-8", errors="replace", bufsize=1,
            creationflags=NO_WINDOW,
        )
        threading.Thread(target=self._reader, args=(self.proc,), daemon=True).start()

    def _reader(self, proc) -> None:
        try:
            for line in proc.stdout:
                self.q.put(("line", line.rstrip("\r\n")))
        except Exception:
            pass
        code = proc.wait()
        self.q.put(("exit", proc, code))

    def _stop(self, proc) -> None:
        try:
            proc.stdin.write("stop\n")
            proc.stdin.flush()
        except Exception:
            pass
        try:
            proc.wait(timeout=4)
        except subprocess.TimeoutExpired:
            proc.terminate()
            try:
                proc.wait(timeout=3)
            except subprocess.TimeoutExpired:
                proc.kill()

    def stop(self) -> None:
        p = self.proc
        if p is not None and p.poll() is None:
            threading.Thread(target=self._stop, args=(p,), daemon=True).start()

    def stop_sync(self) -> None:
        p = self.proc
        if p is not None and p.poll() is None:
            self._stop(p)

    def kill(self) -> None:
        p = self.proc
        if p is not None and p.poll() is None:
            try:
                p.kill()
            except Exception:
                pass


# --------------------------------------------------------------------------
# Publicar online (túnel Cloudflare "quick tunnel": link https grátis, sem mexer no roteador)
# --------------------------------------------------------------------------
CLOUDFLARED_URL = "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe"
CLOUDFLARED_EXE = APP_DIR / "cloudflared.exe"
# endereço do túnel (ignora "api.trycloudflare.com", que aparece em mensagens de erro)
TUNNEL_URL_RE = re.compile(r"https://(?!api\.)[a-z0-9-]+\.trycloudflare\.com", re.IGNORECASE)


def find_cloudflared():
    """Procura o cloudflared: na pasta do painel ou instalado no Windows (PATH)."""
    if CLOUDFLARED_EXE.is_file():
        return str(CLOUDFLARED_EXE)
    return shutil.which("cloudflared")


def download_cloudflared(q: queue.Queue, dest: Path) -> None:
    """Baixa o cloudflared oficial (GitHub da Cloudflare). Rodar em outra thread."""
    tmp = dest.with_suffix(".part")
    try:
        req = urllib.request.Request(CLOUDFLARED_URL, headers={"User-Agent": "PainelServidor"})
        got = 0
        with urllib.request.urlopen(req, timeout=30) as r, open(tmp, "wb") as f:
            total = int(r.headers.get("Content-Length") or 0)
            while True:
                chunk = r.read(65536)
                if not chunk:
                    break
                f.write(chunk)
                got += len(chunk)
                q.put(("tdl", got, total))
        with open(tmp, "rb") as f:
            head = f.read(2)
        if got < 5_000_000 or head != b"MZ":      # um .exe de verdade tem dezenas de MB e começa com "MZ"
            raise RuntimeError("o arquivo baixado parece inválido")
        os.replace(tmp, dest)
        q.put(("tdl_ok", str(dest)))
    except Exception as e:
        try:
            tmp.unlink()
        except Exception:
            pass
        q.put(("tdl_err", str(e)))


class TunnelManager:
    """Liga/desliga o cloudflared e descobre o link público pelo que ele escreve."""

    def __init__(self, q: queue.Queue):
        self.q = q
        self.proc = None

    def running(self) -> bool:
        return self.proc is not None and self.proc.poll() is None

    def start(self, exe: str, port: int) -> None:
        self.proc = subprocess.Popen(
            [exe, "tunnel", "--no-autoupdate", "--protocol", "http2", "--url", f"http://127.0.0.1:{port}"],
            stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
            text=True, encoding="utf-8", errors="replace", bufsize=1,
            creationflags=NO_WINDOW,
        )
        threading.Thread(target=self._reader, args=(self.proc,), daemon=True).start()

    def _reader(self, proc) -> None:
        try:
            for line in proc.stdout:
                line = line.rstrip("\r\n")
                self.q.put(("tline", proc, line))
                m = TUNNEL_URL_RE.search(line)
                if m:
                    self.q.put(("turl", proc, m.group(0)))
        except Exception:
            pass
        self.q.put(("texit", proc, proc.wait()))

    def stop(self) -> None:
        p = self.proc
        if p is not None and p.poll() is None:
            threading.Thread(target=self._stop, args=(p,), daemon=True).start()

    def _stop(self, p) -> None:
        try:
            p.terminate()
            p.wait(timeout=3)
        except Exception:
            try:
                p.kill()
            except Exception:
                pass

    def kill(self) -> None:
        p = self.proc
        if p is not None and p.poll() is None:
            try:
                p.kill()
            except Exception:
                pass


# --------------------------------------------------------------------------
# Pacote para celular (MaldiVes) e endereço fixo (Tailscale Funnel)
# --------------------------------------------------------------------------
class PackageError(Exception):
    pass


class TailscaleError(Exception):
    def __init__(self, msg, link=""):
        super().__init__(msg)
        self.link = link


PKG_EXCLUDE_DIRS = {".git", "node_modules", "save", "__MACOSX", ".vscode", ".idea"}
PKG_EXCLUDE_FILES = {"Game.rpgproject", "package.json", "Thumbs.db", ".DS_Store", "desktop.ini"}
PKG_EXCLUDE_EXT = {".rpgproject", ".bak", ".tmp", ".log"}
PKG_STORED_EXT = {".png", ".jpg", ".jpeg", ".gif", ".ogg", ".m4a", ".mp3", ".wav", ".webm", ".mp4",
                  ".woff", ".woff2", ".zip", ".rpgmvp", ".rpgmvo", ".rpgmvm"}   # já comprimidos: só guarda
PKG_TOP = "RPG-Online"


def patch_plugins_js(text: str, url: str, build: str) -> str:
    """Escreve o endereço do servidor e a versão do jogo nos parâmetros do plugin MultiplayerBeta."""
    m = re.search(r"\$plugins\s*=\s*(\[.*\])\s*;?\s*$", text, re.S)
    if not m:
        raise PackageError("Não entendi o arquivo js/plugins.js do projeto.")
    try:
        arr = json.loads(m.group(1))
    except ValueError:
        raise PackageError("O arquivo js/plugins.js tem um formato inesperado.")
    entry = next((e for e in arr if str(e.get("name", "")).lower() == "multiplayerbeta"), None)
    if entry is None:
        raise PackageError("O plugin MultiplayerBeta não está na lista de plugins do projeto "
                           "(Gerenciador de Plugins do RPG Maker).")
    if not entry.get("status", False):
        raise PackageError("O plugin MultiplayerBeta está desligado (OFF) no projeto.")
    params = entry.setdefault("parameters", {})
    params["ServerURL"] = url
    params["BuildStamp"] = build
    body = "[\n" + ",\n".join(json.dumps(e, ensure_ascii=False, separators=(",", ":")) for e in arr) + "\n]"
    return text[:m.start(1)] + body + text[m.end(1):]


def package_readme(url: str, build: str) -> str:
    return (
        "RPG ONLINE - PACOTE PARA CELULAR\r\n"
        "=================================\r\n\r\n"
        f"Criado em: {datetime.now():%d/%m/%Y %H:%M}\r\n"
        f"Servidor:  {url}\r\n"
        f"Versão:    {build}\r\n\r\n"
        "COMO USAR NO CELULAR (Android + MaldiVes)\r\n"
        "1) Copie este arquivo .zip para o celular (WhatsApp, Drive, cabo...).\r\n"
        "2) No celular, extraia o .zip (app Arquivos): vai aparecer a pasta \"RPG-Online\".\r\n"
        "3) Abra o MaldiVes e adicione/abra a pasta \"RPG-Online\" (a que tem o arquivo index.html).\r\n"
        "4) Com internet (Wi-Fi ou dados móveis), abra o jogo. Na tela de login deve aparecer\r\n"
        "   \"Conectado!\". Crie sua conta e jogue.\r\n\r\n"
        "SE O ENDEREÇO MUDAR\r\n"
        "Na tela de login, toque em \"(alterar)\" ao lado de \"Servidor\" e cole o novo endereço.\r\n\r\n"
        "SE APARECER \"versão nova do jogo\"\r\n"
        "O jogo foi atualizado no servidor. Peça um pacote novo ao administrador.\r\n"
    )


def build_package(game_dir, dest_zip, url: str, build: str, progress=None) -> dict:
    """Cria o .zip do jogo para o celular, já com o endereço do servidor dentro."""
    root = Path(game_dir)
    plugins_js = root / "js" / "plugins.js"
    if not plugins_js.is_file():
        raise PackageError("Não achei js/plugins.js na pasta do jogo.")
    patched = patch_plugins_js(plugins_js.read_text(encoding="utf-8-sig"), url, build)
    dest = Path(dest_zip)
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(".part")

    files = []
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = sorted(d for d in dirnames if d not in PKG_EXCLUDE_DIRS)
        for fn in sorted(filenames):
            if fn in PKG_EXCLUDE_FILES or Path(fn).suffix.lower() in PKG_EXCLUDE_EXT:
                continue
            full = Path(dirpath) / fn
            if full.resolve() in (tmp.resolve(), dest.resolve()):
                continue
            files.append((full, full.relative_to(root).as_posix()))
    if not any(rel == "index.html" for _, rel in files):
        raise PackageError("Não achei o index.html na pasta do jogo.")

    total = len(files)
    try:
        with zipfile.ZipFile(tmp, "w") as z:
            for i, (full, rel) in enumerate(files, 1):
                arc = f"{PKG_TOP}/{rel}"
                if rel == "js/plugins.js":
                    z.writestr(arc, patched, compress_type=zipfile.ZIP_DEFLATED)
                else:
                    stored = Path(rel).suffix.lower() in PKG_STORED_EXT
                    z.write(full, arc, compress_type=zipfile.ZIP_STORED if stored else zipfile.ZIP_DEFLATED)
                if progress and (i % 40 == 0 or i == total):
                    progress(i, total)
            z.writestr(f"{PKG_TOP}/LEIA-ME.txt", package_readme(url, build))
        with zipfile.ZipFile(tmp) as z:       # confere o que foi gravado
            if z.testzip() is not None:
                raise PackageError("O arquivo gerado ficou com defeito. Tente de novo.")
            if url.encode("utf-8") not in z.read(f"{PKG_TOP}/js/plugins.js"):
                raise PackageError("Não consegui gravar o endereço dentro do pacote.")
        os.replace(tmp, dest)
    except Exception:
        try:
            tmp.unlink()
        except Exception:
            pass
        raise
    return {"files": total, "bytes": dest.stat().st_size}


def fetch_build(port: int) -> str:
    """Pergunta ao servidor local qual é a versão atual do jogo."""
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/__mp/build", timeout=6) as r:
            data = json.loads(r.read().decode("utf-8"))
    except Exception:
        raise PackageError("Não consegui falar com o servidor. Ele está ligado (ONLINE)?")
    build = str(data.get("build", ""))
    if not build:
        raise PackageError("O servidor não informou a versão do jogo. Confira a \"Pasta do jogo\" em Configurações.")
    return build


def find_tailscale():
    p = shutil.which("tailscale")
    if p:
        return p
    for c in (r"C:\Program Files\Tailscale\tailscale.exe", r"C:\Program Files (x86)\Tailscale\tailscale.exe"):
        if Path(c).is_file():
            return c
    return None


def run_cmd(args, timeout=30):
    r = subprocess.run(args, capture_output=True, text=True, encoding="utf-8", errors="replace",
                       timeout=timeout, creationflags=NO_WINDOW)
    return r.returncode, (r.stdout or "") + (r.stderr or "")


def tailscale_enable(exe: str, port: int) -> str:
    """Liga o Funnel (endereço público fixo) e devolve o endereço https."""
    try:
        rc, out = run_cmd([exe, "status", "--json"], 15)
        data = json.loads(out)
    except Exception:
        raise TailscaleError("Não consegui falar com o Tailscale. Abra o programa Tailscale e entre na sua conta.")
    state = data.get("BackendState")
    if state != "Running":
        raise TailscaleError(f"O Tailscale não está conectado (estado: {state}). Abra o Tailscale e faça login.")
    name = ((data.get("Self") or {}).get("DNSName") or "").rstrip(".")
    if not name:
        raise TailscaleError("O Tailscale não informou o nome deste computador. Ative o MagicDNS no painel do Tailscale.")
    try:
        rc, out = run_cmd([exe, "funnel", "--bg", str(port)], 45)
    except subprocess.TimeoutExpired:
        raise TailscaleError("O Tailscale demorou demais para responder. Tente de novo.")
    m = re.search(r"https://login\.tailscale\.com/\S+", out)
    if m:
        raise TailscaleError("Falta liberar o Funnel (e o HTTPS) na sua conta Tailscale.", link=m.group(0))
    if rc != 0:
        raise TailscaleError("O Tailscale recusou: " + out.strip()[-300:])
    return "https://" + name


def tailscale_reset(exe: str) -> None:
    try:
        run_cmd([exe, "funnel", "reset"], 10)
    except Exception:
        pass


# --------------------------------------------------------------------------
# Interface
# --------------------------------------------------------------------------
class App(tk.Tk):
    def __init__(self):
        super().__init__()
        self.cfg = load_config()
        self.q: queue.Queue = queue.Queue()
        self.mgr = ServerManager(self.q)
        atexit.register(self.mgr.kill)

        self.state = "OFFLINE"  # OFFLINE | LIGANDO | ONLINE | DESLIGANDO
        self.started_at = None
        self.user_stop = False
        self.online: list = []
        self.accounts: list = []
        self.characters: list = []
        self.db_exists = False
        self.server_dir = find_server_dir(self.cfg.get("server_dir", ""))
        self.node_ver = node_version()
        gd = self.cfg.get("game_dir", "")
        self.game_dir = gd if valid_game(gd, self.server_dir) else ""
        self.web_on = False  # servidor entregando o jogo ao navegador
        self.tunnel = TunnelManager(self.q)
        atexit.register(self.tunnel.kill)
        self.tunnel_url = ""
        self.tunnel_state = "OFF"   # OFF | BAIXANDO | INICIANDO | ON
        self.dl_pct = 0
        self.tunnel_auto = False    # publicação iniciada automaticamente (sem perguntas)
        self.ts_active = False      # endereço fixo (Tailscale Funnel) ligado por este painel
        self.ts_busy = False
        self.pkg_busy = False

        self.title(f"{APP_TITLE}  {VERSION}")
        self.geometry("1020x740")
        self.minsize(900, 600)
        self.configure(bg=C["bg"])
        try:
            self.iconbitmap(resource("icone.ico"))
        except Exception:
            pass

        self.setup_style()
        self.build_ui()
        self.protocol("WM_DELETE_WINDOW", self.on_close)

        if self.server_dir:
            self.cfg["server_dir"] = self.server_dir
            save_config(self.cfg)
            self.add_log(f"Pasta do servidor: {self.server_dir}", "info")
        else:
            self.add_log("Pasta do servidor NAO encontrada. Va em Configuracoes.", "err")
        if not self.node_ver:
            self.add_log("Node.js NAO encontrado no computador. Instale em nodejs.org.", "err")
        else:
            self.add_log(f"Node.js detectado: {self.node_ver}", "info")
        if self.game_dir:
            self.add_log(f"Pasta do jogo (navegador): {self.game_dir}", "info")

        self.refresh_accounts()
        self.refresh_characters()
        self.update_ui()
        self.after(100, self.poll)
        self.after(1000, self.tick)
        if self.cfg.get("autostart") and self.can_start():
            self.after(600, self.start_server)

    # ---------------- estilo ----------------
    def setup_style(self):
        s = ttk.Style(self)
        s.theme_use("clam")
        s.configure("Treeview", background=C["panel"], fieldbackground=C["panel"],
                    foreground=C["text"], rowheight=28, borderwidth=0, font=(FONT, 10))
        s.configure("Treeview.Heading", background="#14233f", foreground=C["accent"],
                    relief="flat", font=(FONT, 10, "bold"), padding=6)
        s.map("Treeview", background=[("selected", "#1f3a66")],
              foreground=[("selected", "#ffffff")])
        s.map("Treeview.Heading", background=[("active", "#1a2f55")])
        s.configure("TNotebook", background=C["bg"], borderwidth=0)
        s.configure("TNotebook.Tab", background="#0f1a30", foreground=C["muted"],
                    padding=(18, 8), font=(FONT, 10, "bold"), borderwidth=0)
        s.map("TNotebook.Tab", background=[("selected", C["panel"])],
              foreground=[("selected", C["accent"])])
        s.configure("Vertical.TScrollbar", background="#14233f", troughcolor=C["panel"],
                    arrowcolor=C["muted"], bordercolor=C["panel"], relief="flat")

    def button(self, parent, text, cmd, bg, fg="#04130a", width=None):
        b = tk.Button(parent, text=text, command=cmd, bg=bg, fg=fg,
                      activebackground=bg, activeforeground=fg, relief="flat",
                      font=(FONT, 11, "bold"), padx=18, pady=8, cursor="hand2", bd=0)
        if width:
            b.configure(width=width)
        return b

    def card(self, parent, title, col):
        f = tk.Frame(parent, bg=C["panel"], highlightbackground=C["line"], highlightthickness=1)
        f.grid(row=0, column=col, sticky="nsew", padx=(0 if col == 0 else 8, 0))
        parent.columnconfigure(col, weight=1)
        tk.Label(f, text=title, bg=C["panel"], fg=C["muted"], font=(FONT, 9)).pack(
            anchor="w", padx=14, pady=(10, 0))
        v = tk.Label(f, text="-", bg=C["panel"], fg=C["text"], font=(FONT, 20, "bold"))
        v.pack(anchor="w", padx=14, pady=(0, 10))
        return v

    def make_tree(self, parent, columns, widths):
        wrap = tk.Frame(parent, bg=C["panel"])
        tree = ttk.Treeview(wrap, columns=[c[0] for c in columns], show="headings")
        for (key, label), w in zip(columns, widths):
            tree.heading(key, text=label)
            tree.column(key, width=w, anchor="w")
        sb = ttk.Scrollbar(wrap, orient="vertical", command=tree.yview)
        tree.configure(yscrollcommand=sb.set)
        tree.pack(side="left", fill="both", expand=True)
        sb.pack(side="right", fill="y")
        return wrap, tree

    # ---------------- construcao da tela ----------------
    def build_ui(self):
        head = tk.Frame(self, bg=C["bg"])
        head.pack(fill="x", padx=18, pady=(14, 6))
        left = tk.Frame(head, bg=C["bg"])
        left.pack(side="left")
        try:
            self.logo_img = tk.PhotoImage(file=resource("icone_64.png"))
            tk.Label(left, image=self.logo_img, bg=C["bg"]).pack(side="left", padx=(0, 12))
        except Exception:
            pass
        titles = tk.Frame(left, bg=C["bg"])
        titles.pack(side="left")
        tk.Label(titles, text=APP_TITLE, bg=C["bg"], fg=C["accent"],
                 font=(FONT, 20, "bold")).pack(anchor="w")
        tk.Label(titles, text=f"RPG Maker MV Online  |  {VERSION}", bg=C["bg"],
                 fg=C["muted"], font=(FONT, 10)).pack(anchor="w")

        right = tk.Frame(head, bg=C["bg"])
        right.pack(side="right")
        self.web_btn = self.button(right, "ABRIR NO NAVEGADOR", self.open_web, C["panel2"], C["text"])
        self.web_btn.pack(side="left", padx=(0, 14))
        self.badge = tk.Label(right, text="● OFFLINE", bg=C["bg"], fg=C["red"],
                              font=(FONT, 14, "bold"))
        self.badge.pack(side="left", padx=(0, 16))
        self.toggle_btn = self.button(right, "LIGAR SERVIDOR", self.toggle, C["green"], width=18)
        self.toggle_btn.pack(side="left")

        self.notice = tk.Label(self, text="", bg=C["bg"], fg=C["red"], font=(FONT, 10),
                               anchor="w")
        self.notice.pack(fill="x", padx=20)

        cards = tk.Frame(self, bg=C["bg"])
        cards.pack(fill="x", padx=18, pady=(6, 10))
        self.v_online = self.card(cards, "JOGADORES ONLINE", 0)
        self.v_accounts = self.card(cards, "CONTAS CADASTRADAS", 1)
        self.v_uptime = self.card(cards, "TEMPO LIGADO", 2)
        self.v_port = self.card(cards, "PORTA", 3)

        nb = ttk.Notebook(self)
        nb.pack(fill="both", expand=True, padx=18, pady=(0, 14))
        self.nb = nb

        # --- aba jogadores online
        t1 = tk.Frame(nb, bg=C["panel"])
        nb.add(t1, text="  Jogadores Online  ")
        wrap, self.tree_players = self.make_tree(
            t1, [("char", "Personagem"), ("user", "Conta"), ("map", "Mapa"), ("status", "Situação")],
            [240, 200, 250, 190])
        wrap.pack(fill="both", expand=True, padx=8, pady=8)
        self.tree_players.tag_configure("world", foreground=C["green"])
        self.tree_players.tag_configure("login", foreground=C["amber"])

        # --- aba log
        t2 = tk.Frame(nb, bg=C["panel"])
        nb.add(t2, text="  Log em Tempo Real  ")
        bar = tk.Frame(t2, bg=C["panel"])
        bar.pack(fill="x", padx=8, pady=(8, 0))
        self.autoscroll = tk.BooleanVar(value=True)
        tk.Checkbutton(bar, text="Rolagem automática", variable=self.autoscroll,
                       bg=C["panel"], fg=C["text"], selectcolor=C["bg"],
                       activebackground=C["panel"], activeforeground=C["text"],
                       font=(FONT, 10)).pack(side="left")
        self.button(bar, "Limpar", self.clear_log, C["panel2"], C["text"]).pack(side="right")
        lw = tk.Frame(t2, bg=C["panel"])
        lw.pack(fill="both", expand=True, padx=8, pady=8)
        self.log = tk.Text(lw, bg="#050810", fg=C["text"], font=(FONT, 10), relief="flat",
                           wrap="word", state="disabled", insertbackground=C["text"],
                           padx=10, pady=8)
        lsb = ttk.Scrollbar(lw, orient="vertical", command=self.log.yview)
        self.log.configure(yscrollcommand=lsb.set)
        self.log.pack(side="left", fill="both", expand=True)
        lsb.pack(side="right", fill="y")
        for tag, color in (("ts", C["muted"]), ("ok", C["green"]), ("info", C["cyan"]),
                           ("warn", C["amber"]), ("err", C["red"]), ("plain", C["text"])):
            self.log.tag_configure(tag, foreground=color)

        # --- aba contas
        t3 = tk.Frame(nb, bg=C["panel"])
        nb.add(t3, text="  Contas Cadastradas  ")
        bar3 = tk.Frame(t3, bg=C["panel"])
        bar3.pack(fill="x", padx=8, pady=(8, 0))
        tk.Label(bar3, text="Buscar:", bg=C["panel"], fg=C["muted"], font=(FONT, 10)).pack(side="left")
        self.search = tk.StringVar()
        self.search.trace_add("write", lambda *a: self.render_accounts())
        tk.Entry(bar3, textvariable=self.search, bg="#0a1220", fg=C["text"],
                 insertbackground=C["text"], relief="flat", font=(FONT, 11),
                 width=24).pack(side="left", padx=8, ipady=4)
        self.button(bar3, "Atualizar", self.refresh_accounts, C["panel2"], C["text"]).pack(side="right")
        self.acc_label = tk.Label(t3, text="", bg=C["panel"], fg=C["muted"], font=(FONT, 10),
                                  anchor="w")
        self.acc_label.pack(fill="x", padx=10, pady=(6, 0))
        wrap3, self.tree_acc = self.make_tree(
            t3, [("id", "ID"), ("user", "Usuário"), ("created", "Criada em"), ("on", "Situação")],
            [70, 300, 200, 150])
        wrap3.pack(fill="both", expand=True, padx=8, pady=8)
        self.tree_acc.tag_configure("on", foreground=C["green"])

        # --- aba personagens
        t5 = tk.Frame(nb, bg=C["panel"])
        nb.add(t5, text="  Personagens  ")
        bar5 = tk.Frame(t5, bg=C["panel"])
        bar5.pack(fill="x", padx=8, pady=(8, 0))
        self.button(bar5, "Atualizar", self.refresh_characters, C["panel2"], C["text"]).pack(side="right")
        self.char_label = tk.Label(t5, text="", bg=C["panel"], fg=C["muted"], font=(FONT, 10),
                                   anchor="w")
        self.char_label.pack(fill="x", padx=10, pady=(6, 0))
        wrap5, self.tree_chars = self.make_tree(
            t5, [("id", "ID"), ("name", "Personagem"), ("acc", "Conta"), ("cls", "Classe (ator)"),
                 ("lvl", "Nível"), ("map", "Último mapa"), ("upd", "Atualizado"), ("on", "Situação")],
            [50, 170, 150, 100, 60, 190, 140, 90])
        wrap5.pack(fill="both", expand=True, padx=8, pady=8)
        self.tree_chars.tag_configure("on", foreground=C["green"])

        # --- aba publicar online
        t6 = tk.Frame(nb, bg=C["panel"])
        nb.add(t6, text="  Publicar Online  ")
        self.build_publish(t6)

        # --- aba celular
        t7 = tk.Frame(nb, bg=C["panel"])
        nb.add(t7, text="  Celular  ")
        self.build_mobile(t7)

        # --- aba configuracoes
        t4 = tk.Frame(nb, bg=C["panel"])
        nb.add(t4, text="  Configurações  ")
        self.build_settings(t4)

    def build_publish(self, parent):
        pad = dict(padx=18, pady=6)
        tk.Label(parent, text="Publicar o jogo na internet", bg=C["panel"], fg=C["accent"],
                 font=(FONT, 15, "bold")).pack(anchor="w", **pad)
        tk.Label(parent, justify="left", bg=C["panel"], fg=C["text"], font=(FONT, 10),
                 text=("1) Ligue o servidor.   2) Clique em PUBLICAR ONLINE.   "
                       "3) Mande o link para seus amigos: eles só abrem no navegador (computador ou celular).\n"
                       "O link muda cada vez que você publica. Ao parar, o link deixa de funcionar.")
                 ).pack(anchor="w", padx=18, pady=(0, 8))
        self.pub_btn = self.button(parent, "PUBLICAR ONLINE", self.toggle_publish, C["green"], width=22)
        self.pub_btn.pack(anchor="w", padx=18, pady=6)
        self.pub_status = tk.Label(parent, text="", bg=C["panel"], fg=C["muted"], font=(FONT, 11),
                                   anchor="w", justify="left")
        self.pub_status.pack(anchor="w", padx=18, pady=(2, 8))

        row = tk.Frame(parent, bg=C["panel"])
        row.pack(fill="x", padx=18, pady=4)
        self.pub_var = tk.StringVar(value="")
        self.pub_entry = tk.Entry(row, textvariable=self.pub_var, state="readonly", bg="#0a1220", fg=C["green"],
                                  readonlybackground="#0a1220", relief="flat", font=(FONT, 12))
        self.pub_entry.pack(side="left", fill="x", expand=True, ipady=6)
        self.pub_copy = self.button(row, "Copiar", self.copy_link, C["panel2"], C["text"])
        self.pub_copy.pack(side="left", padx=(8, 0))
        self.pub_open = self.button(row, "Abrir", self.open_link, C["panel2"], C["text"])
        self.pub_open.pack(side="left", padx=(8, 0))

        self.var_autopub = tk.BooleanVar(value=bool(self.cfg.get("autopublish")))
        tk.Checkbutton(parent, text="Publicar automaticamente quando o servidor ligar",
                       variable=self.var_autopub, command=self.save_autopub, bg=C["panel"], fg=C["text"],
                       selectcolor=C["bg"], activebackground=C["panel"], activeforeground=C["text"],
                       font=(FONT, 10)).pack(anchor="w", padx=18, pady=(12, 2))
        tk.Label(parent, justify="left", bg=C["panel"], fg=C["amber"], font=(FONT, 10),
                 text=("Atenção: por enquanto, qualquer pessoa que receber o link pode criar uma conta.\n"
                       "Compartilhe só com quem você confia. (Código de convite: próxima etapa.)")
                 ).pack(anchor="w", padx=18, pady=(8, 2))
        tk.Label(parent, justify="left", bg=C["panel"], fg=C["muted"], font=(FONT, 9),
                 text=("Para publicar, o painel usa o programa gratuito \"cloudflared\" da Cloudflare. "
                       "Se ele não estiver no PC, o painel baixa uma vez (cerca de 40 MB).\n"
                       "O seu computador precisa ficar ligado e sem suspensão enquanto o jogo estiver no ar.")
                 ).pack(anchor="w", padx=18, pady=(8, 2))

    def build_mobile(self, parent):
        tk.Label(parent, text="Aplicativo do celular (MaldiVes)", bg=C["panel"], fg=C["accent"],
                 font=(FONT, 15, "bold")).pack(anchor="w", padx=18, pady=(8, 2))
        tk.Label(parent, justify="left", bg=C["panel"], fg=C["text"], font=(FONT, 10),
                 text=("O jogo do celular guarda o endereço do servidor dentro dele, por isso o endereço "
                       "precisa ser FIXO.\nPasso 1: defina o endereço fixo.   "
                       "Passo 2: gere o pacote e mande o .zip para o celular.")
                 ).pack(anchor="w", padx=18, pady=(0, 6))

        tk.Label(parent, text="1) Endereço fixo do servidor", bg=C["panel"], fg=C["cyan"],
                 font=(FONT, 11, "bold")).pack(anchor="w", padx=18, pady=(4, 2))
        row = tk.Frame(parent, bg=C["panel"])
        row.pack(fill="x", padx=18, pady=2)
        self.fixed_var = tk.StringVar(value=self.cfg.get("fixed_url", ""))
        tk.Entry(row, textvariable=self.fixed_var, bg="#0a1220", fg=C["green"], insertbackground=C["text"],
                 relief="flat", font=(FONT, 12)).pack(side="left", fill="x", expand=True, ipady=6)
        self.button(row, "Salvar", self.save_fixed_url, C["panel2"], C["text"]).pack(side="left", padx=(8, 0))
        self.ts_btn = self.button(row, "Ativar com Tailscale", self.enable_tailscale, C["accent"], "#00131f")
        self.ts_btn.pack(side="left", padx=(8, 0))
        self.ts_off = self.button(row, "Parar", self.disable_tailscale, C["panel2"], C["text"])
        self.ts_off.pack(side="left", padx=(8, 0))
        self.fixed_status = tk.Label(parent, text="", bg=C["panel"], fg=C["muted"], font=(FONT, 10),
                                     anchor="w", justify="left")
        self.fixed_status.pack(anchor="w", padx=18, pady=(2, 6))

        tk.Label(parent, text="2) Pacote para o celular", bg=C["panel"], fg=C["cyan"],
                 font=(FONT, 11, "bold")).pack(anchor="w", padx=18, pady=(4, 2))
        row2 = tk.Frame(parent, bg=C["panel"])
        row2.pack(fill="x", padx=18, pady=2)
        self.pkg_btn = self.button(row2, "GERAR PACOTE PARA CELULAR", self.generate_package, C["green"], width=30)
        self.pkg_btn.pack(side="left")
        self.button(row2, "Abrir pasta dos pacotes", self.open_packages, C["panel2"], C["text"]).pack(
            side="left", padx=(8, 0))
        self.pkg_status = tk.Label(parent, text="", bg=C["panel"], fg=C["muted"], font=(FONT, 10),
                                   anchor="w", justify="left")
        self.pkg_status.pack(anchor="w", padx=18, pady=(2, 4))
        tk.Label(parent, justify="left", bg=C["panel"], fg=C["muted"], font=(FONT, 9),
                 text=("Se o jogo for atualizado depois, o celular mostra \"versão nova do jogo\" e você gera um pacote novo.\n"
                       "Sem Tailscale? Cole aqui qualquer endereço fixo que você tenha (ex.: um domínio com Cloudflare) e clique em Salvar.")
                 ).pack(anchor="w", padx=18, pady=(2, 2))

    def build_settings(self, parent):
        pad = dict(padx=16, pady=8)
        parent.columnconfigure(1, weight=1)

        def lbl(text, row):
            tk.Label(parent, text=text, bg=C["panel"], fg=C["text"], font=(FONT, 11)).grid(
                row=row, column=0, sticky="w", **pad)

        def entry(var, row, width=None):
            e = tk.Entry(parent, textvariable=var, bg="#0a1220", fg=C["text"],
                         insertbackground=C["text"], relief="flat", font=(FONT, 11))
            if width:
                e.configure(width=width)
            e.grid(row=row, column=1, sticky="ew" if not width else "w", ipady=5, **pad)
            return e

        lbl("Porta do servidor:", 0)
        self.var_port = tk.StringVar(value=str(self.cfg.get("port", 3000)))
        entry(self.var_port, 0, width=10)

        lbl("Pasta do servidor:", 1)
        self.var_dir = tk.StringVar(value=self.server_dir)
        entry(self.var_dir, 1)
        self.button(parent, "Procurar...", self.browse_dir, C["panel2"], C["text"]).grid(
            row=1, column=2, padx=(0, 16))

        lbl("Pasta do jogo (navegador):", 2)
        self.var_game = tk.StringVar(value=self.game_dir)
        entry(self.var_game, 2)
        self.button(parent, "Procurar...", self.browse_game, C["panel2"], C["text"]).grid(
            row=2, column=2, padx=(0, 16))
        tk.Label(parent, text="(opcional) pasta do projeto do RPG Maker ou do jogo exportado para Web - "
                              "a que tem o index.html", bg=C["panel"], fg=C["muted"],
                 font=(FONT, 9)).grid(row=3, column=1, sticky="w", padx=16)

        self.var_auto = tk.BooleanVar(value=bool(self.cfg.get("autostart")))
        tk.Checkbutton(parent, text="Ligar o servidor automaticamente ao abrir o painel",
                       variable=self.var_auto, bg=C["panel"], fg=C["text"],
                       selectcolor=C["bg"], activebackground=C["panel"],
                       activeforeground=C["text"], font=(FONT, 11)).grid(
            row=4, column=0, columnspan=3, sticky="w", **pad)

        self.button(parent, "SALVAR", self.save_settings, C["accent"], "#00131f").grid(
            row=5, column=0, sticky="w", **pad)

        node_txt = f"Node.js: {self.node_ver}  ✔" if self.node_ver else "Node.js: NÃO ENCONTRADO  ✘"
        tk.Label(parent, text=node_txt, bg=C["panel"],
                 fg=C["green"] if self.node_ver else C["red"], font=(FONT, 11)).grid(
            row=6, column=0, columnspan=3, sticky="w", **pad)
        tk.Label(parent, text="Banco de dados: data.db (dentro da pasta do servidor)",
                 bg=C["panel"], fg=C["muted"], font=(FONT, 10)).grid(
            row=7, column=0, columnspan=3, sticky="w", **pad)
        tk.Label(parent, text="Segurança: o painel lê só ID, usuário e data. A senha nunca é lida.",
                 bg=C["panel"], fg=C["muted"], font=(FONT, 10)).grid(
            row=8, column=0, columnspan=3, sticky="w", **pad)

    # ---------------- acoes ----------------
    def browse_dir(self):
        d = filedialog.askdirectory(title="Escolha a pasta que contem o server.js")
        if d:
            self.var_dir.set(d)

    def browse_game(self):
        d = filedialog.askdirectory(title="Escolha a pasta do jogo (a que tem o index.html)")
        if d:
            self.var_game.set(d)

    def open_web(self):
        webbrowser.open(f"http://localhost:{int(self.cfg.get('port', 3000))}/")

    def save_settings(self):
        try:
            port = int(self.var_port.get().strip())
            if not 1 <= port <= 65535:
                raise ValueError
        except ValueError:
            messagebox.showerror("Porta inválida", "Digite uma porta entre 1 e 65535.")
            return
        folder = self.var_dir.get().strip()
        if not has_server(folder):
            messagebox.showerror("Pasta inválida",
                                 "Nessa pasta não existe o arquivo server.js.")
            return
        game = self.var_game.get().strip()
        if game and not valid_game(game, folder):
            messagebox.showerror(
                "Pasta do jogo inválida",
                "Essa pasta precisa ter o index.html e a pasta js do jogo, e NÃO pode "
                "conter a pasta do servidor.\n\nEscolha a pasta do projeto do RPG Maker "
                "(ex: RPG ONLINE) ou a do jogo exportado para Web.")
            return
        changed = (port != self.cfg.get("port") or folder != self.server_dir
                   or game != self.game_dir)
        self.cfg.update(port=port, server_dir=folder, game_dir=game,
                        autostart=bool(self.var_auto.get()))
        save_config(self.cfg)
        self.server_dir = folder
        self.game_dir = game
        self.refresh_accounts()
        self.update_ui()
        self.add_log("Configurações salvas.", "info")
        if changed and self.mgr.running():
            messagebox.showinfo("Reinicie o servidor",
                                "Desligue e ligue o servidor para aplicar as mudanças.")

    # ---------------- celular: endereço fixo e pacote ----------------
    def save_fixed_url(self):
        url = self.fixed_var.get().strip().rstrip("/")
        if url and not re.match(r"^https?://\S+$", url):
            messagebox.showerror("Endereço fixo", "O endereço precisa começar com http:// ou https://")
            return
        self.cfg["fixed_url"] = url
        save_config(self.cfg)
        self.fixed_var.set(url)
        self.add_log("Endereço fixo salvo: " + (url or "(vazio)"), "info")
        self.update_ui()

    def enable_tailscale(self):
        if self.ts_busy:
            return
        exe = find_tailscale()
        if not exe:
            if messagebox.askyesno("Tailscale",
                                   "O Tailscale (gratuito) não foi encontrado neste computador.\n\n"
                                   "Instale, entre na sua conta e volte aqui.\nAbrir a página de download?"):
                webbrowser.open("https://tailscale.com/download")
            return
        if self.state != "ONLINE":
            messagebox.showinfo("Tailscale", "Ligue o servidor primeiro (botão LIGAR SERVIDOR).")
            return
        self.ts_busy = True
        self.add_log("Ativando o endereço fixo (Tailscale)...", "info")
        self.update_ui()
        port = int(self.cfg.get("port", 3000))

        def work():
            try:
                self.q.put(("ts_ok", tailscale_enable(exe, port)))
            except TailscaleError as e:
                self.q.put(("ts_err", str(e), e.link))
            except Exception as e:
                self.q.put(("ts_err", f"Erro inesperado: {e}", ""))
        threading.Thread(target=work, daemon=True).start()

    def disable_tailscale(self):
        exe = find_tailscale()
        if not exe or self.ts_busy:
            return
        self.ts_busy = True
        self.update_ui()

        def work():
            tailscale_reset(exe)
            self.q.put(("ts_off",))
        threading.Thread(target=work, daemon=True).start()

    def generate_package(self):
        if self.pkg_busy:
            return
        if self.state != "ONLINE":
            messagebox.showinfo("Pacote para celular",
                                "Ligue o servidor primeiro: o pacote guarda a versão atual do jogo.")
            return
        if not self.game_dir:
            messagebox.showinfo("Pacote para celular",
                                "Escolha a \"Pasta do jogo\" em Configurações (a do projeto do RPG Maker).")
            return
        url = self.cfg.get("fixed_url", "").strip().rstrip("/")
        if not url:
            if self.tunnel_url and messagebox.askyesno(
                    "Endereço temporário",
                    "Você ainda não definiu um endereço fixo.\n\nUsar o link temporário atual?\n" + self.tunnel_url +
                    "\n\nEle muda cada vez que você publica, e o pacote só vai funcionar enquanto este link estiver no ar."):
                url = self.tunnel_url
            else:
                if not self.tunnel_url:
                    messagebox.showinfo("Pacote para celular",
                                        "Defina o endereço fixo (passo 1) ou publique online antes de gerar o pacote.")
                return
        self.pkg_busy = True
        self.pkg_status.configure(text="Preparando...", fg=C["amber"])
        self.update_ui()
        game_dir = self.game_dir
        port = int(self.cfg.get("port", 3000))

        def work():
            try:
                build = fetch_build(port)
                dest = APP_DIR / "pacotes" / f"RPG-Online-celular-{datetime.now():%Y%m%d-%H%M}.zip"
                info = build_package(game_dir, dest, url, build,
                                     progress=lambda i, t: self.q.put(("pkg", i, t)))
                self.q.put(("pkg_ok", str(dest), info, url, build))
            except PackageError as e:
                self.q.put(("pkg_err", str(e)))
            except Exception as e:
                log_error(traceback.format_exc())
                self.q.put(("pkg_err", f"Erro inesperado: {e}"))
        threading.Thread(target=work, daemon=True).start()

    def open_packages(self):
        folder = APP_DIR / "pacotes"
        folder.mkdir(parents=True, exist_ok=True)
        try:
            if os.name == "nt":
                os.startfile(str(folder))
            else:
                webbrowser.open(folder.as_uri())
        except Exception:
            pass

    def update_mobile_ui(self):
        if not hasattr(self, "pkg_btn"):
            return
        ready = self.state == "ONLINE" and bool(self.game_dir) and not self.pkg_busy
        self.pkg_btn.configure(state="normal" if ready else "disabled",
                               bg=C["green"] if ready else C["panel2"],
                               fg="#04130a" if ready else C["muted"])
        if self.ts_busy:
            self.ts_btn.configure(state="disabled", text="Aguarde...")
        else:
            self.ts_btn.configure(state="normal", text="Ativar com Tailscale")
        self.ts_off.configure(state="normal" if (self.ts_active and not self.ts_busy) else "disabled")
        url = self.cfg.get("fixed_url", "")
        if self.ts_active:
            self.fixed_status.configure(text="Endereço fixo ATIVO (Tailscale): " + url, fg=C["green"])
        elif url:
            self.fixed_status.configure(text="Endereço salvo: " + url + "   (deve estar no ar quando o servidor ligar)", fg=C["text"])
        else:
            self.fixed_status.configure(text="Sem endereço fixo. Use \"Ativar com Tailscale\" ou cole um endereço seu.", fg=C["amber"])
        if not self.pkg_busy and not self.pkg_status.cget("text").startswith(("Pronto", "Falhou")):
            if self.state != "ONLINE":
                self.pkg_status.configure(text="Ligue o servidor para gerar o pacote.", fg=C["amber"])
            elif not self.game_dir:
                self.pkg_status.configure(text="Escolha a \"Pasta do jogo\" em Configurações.", fg=C["amber"])
            else:
                self.pkg_status.configure(text="Pronto para gerar.", fg=C["muted"])

    # ---------------- publicar online ----------------
    def save_autopub(self):
        self.cfg["autopublish"] = bool(self.var_autopub.get())
        save_config(self.cfg)

    def toggle_publish(self):
        if self.tunnel_state == "OFF":
            self.start_publish()
        elif self.tunnel_state in ("INICIANDO", "ON"):
            self.stop_publish()

    def start_publish(self, auto: bool = False):
        if self.tunnel_state != "OFF":
            return
        if self.state != "ONLINE":
            if not auto:
                messagebox.showinfo("Publicar online", "Ligue o servidor primeiro (botão LIGAR SERVIDOR).")
            return
        if not self.game_dir:
            if not auto:
                messagebox.showinfo("Publicar online",
                                    "Escolha a \"Pasta do jogo\" em Configurações, para o servidor entregar o jogo.")
            return
        exe = find_cloudflared()
        if not exe:
            if os.name != "nt":
                self.add_log("cloudflared não encontrado. Instale-o (cloudflare.com/products/tunnel) e tente de novo.", "err")
                return
            if not auto and not messagebox.askyesno(
                    "Publicar online",
                    "Para criar o link público o painel usa o programa gratuito \"cloudflared\" "
                    "(da Cloudflare).\n\nBaixar agora? (cerca de 40 MB, só na primeira vez)"):
                return
            self.tunnel_state = "BAIXANDO"
            self.tunnel_auto = auto
            self.dl_pct = 0
            self.add_log("Baixando o cloudflared (programa do túnel)...", "info")
            threading.Thread(target=download_cloudflared, args=(self.q, CLOUDFLARED_EXE), daemon=True).start()
            self.update_ui()
            return
        self.launch_tunnel(exe)

    def launch_tunnel(self, exe: str):
        try:
            self.tunnel.start(exe, int(self.cfg.get("port", 3000)))
        except Exception as e:
            self.add_log(f"Não consegui iniciar o túnel: {e}", "err")
            log_error(traceback.format_exc())
            self.tunnel_state = "OFF"
            self.update_ui()
            return
        self.tunnel_state = "INICIANDO"
        self.tunnel_url = ""
        self.add_log("Criando o link público...", "info")
        proc = self.tunnel.proc
        self.after(45000, lambda: self.check_tunnel_timeout(proc))
        self.update_ui()

    def check_tunnel_timeout(self, proc):
        if proc is self.tunnel.proc and self.tunnel_state == "INICIANDO":
            self.add_log("O link demorou demais para aparecer. Verifique a internet e tente de novo.", "err")
            self.stop_publish()

    def stop_publish(self):
        self.tunnel.stop()
        self.tunnel_state = "OFF"
        self.tunnel_url = ""
        self.add_log("Publicação encerrada.", "warn")
        self.update_ui()

    def copy_link(self):
        if self.tunnel_url:
            self.clipboard_clear()
            self.clipboard_append(self.tunnel_url)
            self.add_log("Link copiado: " + self.tunnel_url, "info")

    def open_link(self):
        if self.tunnel_url:
            webbrowser.open(self.tunnel_url)

    def on_tunnel_item(self, item):
        kind = item[0]
        if kind == "tline":
            line = item[2]
            if re.search(r"\b(ERR|WRN|error|failed)\b", line):   # só o que importa (o resto é barulho)
                self.add_log("[túnel] " + re.sub(r"^\S+\s+", "", line)[:220], "err" if "ERR" in line or "failed" in line else "warn")
        elif kind == "turl":
            if item[1] is self.tunnel.proc and self.tunnel_state in ("INICIANDO", "ON"):
                self.tunnel_url = item[2]
                self.tunnel_state = "ON"
                self.add_log("[ONLINE] Link publicado: " + item[2], "ok")
                try:
                    self.clipboard_clear()
                    self.clipboard_append(item[2])
                    self.add_log("O link já foi copiado. Cole e mande para seus amigos.", "info")
                except Exception:
                    pass
                self.update_ui()
        elif kind == "texit":
            if item[1] is self.tunnel.proc and self.tunnel_state in ("INICIANDO", "ON"):
                self.tunnel_state = "OFF"
                self.tunnel_url = ""
                self.add_log(f"O túnel parou (código {item[2]}). O link deixou de funcionar.", "err")
                self.update_ui()
        elif kind == "tdl":
            if item[2]:
                self.dl_pct = int(item[1] * 100 / item[2])
                self.update_publish_ui()
        elif kind == "tdl_ok":
            self.add_log("cloudflared baixado.", "ok")
            self.tunnel_state = "OFF"
            self.start_publish(auto=True)        # já tem o programa: segue direto para a publicação
        elif kind == "pkg":
            self.pkg_status.configure(text=f"Criando o pacote... {item[1]}/{item[2]} arquivos", fg=C["amber"])
        elif kind == "pkg_ok":
            self.pkg_busy = False
            _, dest, info, url, build = item
            mb = info["bytes"] / (1024 * 1024)
            self.add_log(f"[ONLINE] Pacote criado: {dest}  ({info['files']} arquivos, {mb:.0f} MB)", "ok")
            self.add_log(f"O pacote aponta para {url} (versão {build}).", "info")
            self.pkg_status.configure(text=f"Pronto: {Path(dest).name}  ({mb:.0f} MB)", fg=C["green"])
            self.update_ui()
            self.open_packages()
            messagebox.showinfo("Pacote criado",
                                f"Pacote criado ({mb:.0f} MB):\n{dest}\n\nMande este .zip para o celular, "
                                "extraia e abra a pasta \"RPG-Online\" no MaldiVes.\n"
                                "Dentro do .zip há um LEIA-ME.txt com os passos.")
        elif kind == "pkg_err":
            self.pkg_busy = False
            self.add_log("Falha ao criar o pacote: " + item[1], "err")
            self.pkg_status.configure(text="Falhou: " + item[1], fg=C["red"])
            self.update_ui()
            messagebox.showerror("Pacote para celular", item[1])
        elif kind == "ts_ok":
            self.ts_busy = False
            self.ts_active = True
            self.cfg["fixed_url"] = item[1]
            save_config(self.cfg)
            self.fixed_var.set(item[1])
            self.add_log("[ONLINE] Endereço fixo ativo: " + item[1], "ok")
            self.update_ui()
        elif kind == "ts_err":
            self.ts_busy = False
            self.add_log("Tailscale: " + item[1], "err")
            self.update_ui()
            if item[2]:
                if messagebox.askyesno("Tailscale", item[1] + "\n\nAbrir a página para liberar agora?"):
                    webbrowser.open(item[2])
            else:
                messagebox.showerror("Tailscale", item[1])
        elif kind == "ts_off":
            self.ts_busy = False
            self.ts_active = False
            self.add_log("Endereço fixo (Tailscale) desligado.", "warn")
            self.update_ui()
        elif kind == "tdl_err":
            self.tunnel_state = "OFF"
            self.add_log("Falha ao baixar o cloudflared: " + item[1], "err")
            self.add_log("Baixe manualmente em github.com/cloudflare/cloudflared/releases e salve como "
                         "cloudflared.exe ao lado do painel.", "info")
            self.update_ui()

    def update_publish_ui(self):
        if not hasattr(self, "pub_btn"):
            return
        st = self.tunnel_state
        srv_ok = self.state == "ONLINE"
        can = srv_ok and bool(self.game_dir)
        if st == "OFF":
            self.pub_btn.configure(text="PUBLICAR ONLINE", bg=C["green"], fg="#04130a",
                                   activebackground=C["green"], state="normal" if can else "disabled")
            if not can:
                self.pub_btn.configure(bg=C["panel2"], fg=C["muted"])
        elif st == "BAIXANDO":
            self.pub_btn.configure(text="BAIXANDO...", bg=C["panel2"], fg=C["muted"], state="disabled")
        else:
            self.pub_btn.configure(text="PARAR PUBLICAÇÃO", bg=C["red"], fg="#ffffff",
                                   activebackground=C["red"], state="normal")
        if st == "OFF":
            if not srv_ok:
                msg, col = "Ligue o servidor primeiro (botão LIGAR SERVIDOR).", C["amber"]
            elif not self.game_dir:
                msg, col = "Escolha a \"Pasta do jogo\" em Configurações.", C["amber"]
            else:
                msg, col = "Pronto para publicar.", C["muted"]
        elif st == "BAIXANDO":
            msg, col = f"Baixando o programa do túnel... {self.dl_pct}%", C["amber"]
        elif st == "INICIANDO":
            msg, col = "Criando o link... (pode levar até 30 segundos)", C["amber"]
        else:
            msg, col = "Publicado! O link foi copiado: mande para seus amigos.", C["green"]
            if not srv_ok:
                msg += "\n⚠ O servidor está desligado: o link só funciona com o servidor ligado."
                col = C["amber"]
        self.pub_status.configure(text=msg, fg=col)
        self.pub_var.set(self.tunnel_url)
        has = "normal" if self.tunnel_url else "disabled"
        self.pub_copy.configure(state=has)
        self.pub_open.configure(state=has)

    def can_start(self) -> bool:
        return bool(self.server_dir) and bool(self.node_ver)

    def toggle(self):
        if self.state == "OFFLINE":
            self.start_server()
        elif self.state in ("ONLINE", "LIGANDO"):
            self.stop_server()

    def start_server(self):
        if self.mgr.running():
            return
        if not self.server_dir:
            messagebox.showerror("Servidor", "Pasta do servidor não encontrada.\nVá em Configurações.")
            return
        if not self.node_ver:
            messagebox.showerror("Servidor", "Node.js não encontrado.\nInstale em nodejs.org e reabra o painel.")
            return
        try:
            self.mgr.start(self.server_dir, int(self.cfg.get("port", 3000)), self.game_dir)
        except Exception as e:
            self.add_log(f"Falha ao ligar: {e}", "err")
            log_error(traceback.format_exc())
            return
        self.user_stop = False
        self.state = "LIGANDO"
        self.add_log("Ligando o servidor...", "info")
        self.update_ui()

    def stop_server(self):
        if not self.mgr.running():
            return
        if self.online and not messagebox.askyesno(
                "Desligar servidor",
                f"Há {len(self.online)} jogador(es) conectado(s).\nDesligar mesmo assim?"):
            return
        self.user_stop = True
        self.state = "DESLIGANDO"
        self.mgr.stop()
        self.update_ui()

    def clear_log(self):
        self.log.configure(state="normal")
        self.log.delete("1.0", "end")
        self.log.configure(state="disabled")

    def on_close(self):
        if self.mgr.running():
            if not messagebox.askyesno("Fechar painel",
                                       "Fechar o painel vai DESLIGAR o servidor.\nContinuar?"):
                return
            self.mgr.stop_sync()
        self.tunnel.kill()
        if self.ts_active:                      # não deixa o endereço público apontando para o nada
            exe = find_tailscale()
            if exe:
                tailscale_reset(exe)
        self.destroy()

    def report_callback_exception(self, exc, val, tb):
        log_error("".join(traceback.format_exception(exc, val, tb)))

    # ---------------- log ----------------
    @staticmethod
    def tag_for(line: str) -> str:
        if line.startswith(("[LOGIN]", "[JOIN]", "[+]")):
            return "ok"
        if line.startswith(("[REGISTRO]", "[CHAT]", "[PERSONAGEM]")):
            return "info"
        if line.startswith(("[LOGOUT]", "[-]", "[MONSTRO]")):
            return "warn"
        if re.search(r"\b(ERRO|ERROR)\b", line, re.IGNORECASE):
            return "err"
        return "plain"

    def add_log(self, text: str, tag: str = "plain"):
        ts = datetime.now().strftime("%H:%M:%S")
        w = self.log
        w.configure(state="normal")
        w.insert("end", ts + "  ", "ts")
        w.insert("end", text + "\n", tag)
        lines = int(w.index("end-1c").split(".")[0])
        if lines > 2000:
            w.delete("1.0", f"{lines - 2000}.0")
        w.configure(state="disabled")
        if self.autoscroll.get():
            w.see("end")
        try:
            with open(SERVER_LOG, "a", encoding="utf-8") as f:
                f.write(f"{datetime.now():%Y-%m-%d} {ts}  {text}\n")
        except Exception:
            pass

    # ---------------- eventos do servidor ----------------
    def poll(self):
        try:
            while True:
                item = self.q.get_nowait()
                if item[0] == "line":
                    self.on_line(item[1])
                elif item[0] == "exit":
                    self.on_exit(item[1], item[2])
                else:
                    self.on_tunnel_item(item)
        except queue.Empty:
            pass
        self.after(100, self.poll)

    def on_line(self, line: str):
        if line.startswith("@@EVT "):
            try:
                self.on_event(json.loads(line[6:]))
            except Exception:
                log_error(traceback.format_exc())
            return
        if line.strip():
            self.add_log(line, self.tag_for(line))

    def on_event(self, ev: dict):
        t = ev.get("type")
        if t == "ready":
            self.state = "ONLINE"
            self.web_on = bool(ev.get("web"))
            self.started_at = time.time()
            self.add_log(f"Servidor ONLINE na porta {ev.get('port')}.", "ok")
            self.refresh_accounts()
            self.refresh_characters()
            if self.cfg.get("autopublish") and self.tunnel_state == "OFF" and self.game_dir:
                self.after(800, lambda: self.start_publish(auto=True))
        elif t == "online":
            self.online = ev.get("players", [])
            self.render_players()
            self.render_accounts()
            self.render_characters()
        elif t == "register":
            self.after(300, self.refresh_accounts)
        elif t == "character":
            self.after(300, self.refresh_characters)
        self.update_ui()

    def on_exit(self, proc, code):
        if proc is not self.mgr.proc:
            return
        self.state = "OFFLINE"
        self.started_at = None
        self.web_on = False
        self.online = []
        if self.user_stop:
            self.add_log("Servidor desligado.", "warn")
        else:
            self.add_log(f"O servidor parou (código {code}). Veja as mensagens acima.", "err")
        self.user_stop = False
        self.render_players()
        self.render_accounts()
        self.render_characters()
        self.update_ui()

    # ---------------- renderizacao ----------------
    def render_players(self):
        self.tree_players.delete(*self.tree_players.get_children())
        for p in sorted(self.online, key=lambda x: (x.get("name") or x.get("account", "")).lower()):
            in_world = p.get("inWorld")
            map_id = p.get("mapId") or 0
            map_name = (p.get("mapName") or "").strip() or (f"Mapa {map_id}" if map_id else "")
            self.tree_players.insert(
                "", "end",
                values=(p.get("name") or "(escolhendo personagem)", p.get("account", "?"),
                        map_name if in_world and map_name else "—",
                        ("Em batalha" if p.get("battle") else "No jogo") if in_world
                        else "Selecionando personagem"),
                tags=("world" if in_world else "login",))

    def refresh_accounts(self):
        rows = read_accounts(Path(self.server_dir) / "data.db") if self.server_dir else None
        self.db_exists = rows is not None
        self.accounts = rows or []
        self.render_accounts()
        self.update_ui()

    def refresh_characters(self):
        rows = read_characters(Path(self.server_dir) / "data.db") if self.server_dir else None
        self.characters = rows or []
        self.render_characters()

    def render_characters(self):
        in_world = {(p.get("name") or "").lower() for p in self.online if p.get("inWorld")}
        self.tree_chars.delete(*self.tree_chars.get_children())
        for cid, name, acc, actor, lvl, map_name, upd in self.characters:
            on = name.lower() in in_world
            self.tree_chars.insert(
                "", "end",
                values=(cid, name, acc, f"#{actor}", lvl, map_name or "—", fmt_date(upd),
                        "ONLINE" if on else "—"),
                tags=("on",) if on else ())
        self.char_label.configure(
            text=f"{len(self.characters)} personagem(ns)  |  {len(in_world)} dentro do jogo agora")

    def render_accounts(self):
        online_names = {p.get("account", "").lower() for p in self.online}
        needle = self.search.get().strip().lower() if hasattr(self, "search") else ""
        self.tree_acc.delete(*self.tree_acc.get_children())
        for acc_id, user, created in self.accounts:
            if needle and needle not in user.lower():
                continue
            on = user.lower() in online_names
            self.tree_acc.insert("", "end",
                                 values=(acc_id, user, fmt_date(created), "ONLINE" if on else "—"),
                                 tags=("on",) if on else ())
        if not self.db_exists:
            self.acc_label.configure(text="Banco de dados ainda não criado (ligue o servidor uma vez).")
        else:
            self.acc_label.configure(
                text=f"{len(self.accounts)} conta(s) cadastrada(s)  |  {len(online_names)} online agora")

    def update_ui(self):
        cfg = {
            "OFFLINE": ("● OFFLINE", C["red"], "LIGAR SERVIDOR", C["green"], "#04130a", "normal"),
            "LIGANDO": ("● LIGANDO...", C["amber"], "CANCELAR", C["red"], "#ffffff", "normal"),
            "ONLINE": ("● ONLINE", C["green"], "DESLIGAR SERVIDOR", C["red"], "#ffffff", "normal"),
            "DESLIGANDO": ("● DESLIGANDO...", C["amber"], "AGUARDE...", C["panel2"], C["muted"], "disabled"),
        }[self.state]
        self.badge.configure(text=cfg[0], fg=cfg[1])
        self.toggle_btn.configure(text=cfg[2], bg=cfg[3], fg=cfg[4], activebackground=cfg[3],
                                  activeforeground=cfg[4], state=cfg[5])
        if self.state == "OFFLINE" and not self.can_start():
            self.toggle_btn.configure(state="disabled", bg=C["panel2"], fg=C["muted"])
        problems = []
        if not self.server_dir:
            problems.append("Pasta do servidor não encontrada (veja Configurações).")
        if not self.node_ver:
            problems.append("Node.js não encontrado (instale em nodejs.org).")
        if problems:
            self.notice.configure(text="  ".join(problems), fg=C["red"])
        elif self.tunnel_url:
            self.notice.configure(text="Publicado: " + self.tunnel_url, fg=C["green"])
        else:
            self.notice.configure(text="")
        self.update_publish_ui()
        self.update_mobile_ui()

        web_ok = self.state == "ONLINE" and self.web_on
        self.web_btn.configure(state="normal" if web_ok else "disabled",
                               fg=C["text"] if web_ok else C["muted"])
        self.v_online.configure(text=str(len(self.online)))
        self.v_accounts.configure(text=str(len(self.accounts)))
        self.v_port.configure(text=str(self.cfg.get("port", 3000)))
        self.update_uptime()

    def update_uptime(self):
        if self.started_at and self.state == "ONLINE":
            s = int(time.time() - self.started_at)
            self.v_uptime.configure(text=f"{s // 3600:02d}:{s % 3600 // 60:02d}:{s % 60:02d}")
        else:
            self.v_uptime.configure(text="--:--:--")

    def tick(self):
        self.update_uptime()
        self.after(1000, self.tick)


def main():
    try:  # texto nitido em telas com escala de DPI
        import ctypes
        ctypes.windll.shcore.SetProcessDpiAwareness(1)
    except Exception:
        pass
    try:  # icone proprio na barra de tarefas do Windows
        import ctypes
        ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID("rpgonline.painelservidor.1")
    except Exception:
        pass
    try:
        App().mainloop()
    except Exception:
        log_error(traceback.format_exc())
        raise


if __name__ == "__main__":
    main()
