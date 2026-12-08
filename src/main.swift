// Nspire Datei-Manager – native Mac-Hülle um die Web-Oberfläche (index.html).
// Die Oberfläche ruft über window.webkit.messageHandlers.bridge die Befehle unten auf.
import Cocoa
import WebKit

struct BridgeError: LocalizedError {
    let msg: String
    init(_ m: String) { msg = m }
    var errorDescription: String? { msg }
}

let fm = FileManager.default

final class AppDelegate: NSObject, NSApplicationDelegate, WKScriptMessageHandlerWithReply, WKNavigationDelegate {
    var window: NSWindow!
    var web: WKWebView!

    // Nur für automatische Tests: eigener Ordner statt des echten Arbeitsordners.
    let selfTestRoot = ProcessInfo.processInfo.environment["NSPIRE_SELFTEST_ROOT"].map { URL(fileURLWithPath: $0) }

    // Arbeitsordner: zuletzt gewählter Ordner, sonst ~/Documents/TI-Nspire CX
    var root: URL {
        get {
            if let t = selfTestRoot { return t }
            if let p = UserDefaults.standard.string(forKey: "root"), fm.fileExists(atPath: p) { return URL(fileURLWithPath: p) }
            let docs = fm.urls(for: .documentDirectory, in: .userDomainMask)[0]
            let ti = docs.appendingPathComponent("TI-Nspire CX")
            return fm.fileExists(atPath: ti.path) ? ti : docs
        }
        set { UserDefaults.standard.set(newValue.path, forKey: "root") }
    }

    func applicationDidFinishLaunching(_ n: Notification) {
        buildMenu()
        let cfg = WKWebViewConfiguration()
        cfg.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "bridge")
        web = WKWebView(frame: .zero, configuration: cfg)
        web.navigationDelegate = self
        if #available(macOS 13.3, *) { web.isInspectable = true }

        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1120, height: 720),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable],
                          backing: .buffered, defer: false)
        window.title = "Nspire Datei-Manager"
        window.minSize = NSSize(width: 780, height: 460)
        window.contentView = web
        window.center()
        window.setFrameAutosaveName("Hauptfenster")
        window.makeKeyAndOrderFront(nil)

        let html = Bundle.main.url(forResource: "index", withExtension: "html")!
        web.loadFileURL(html, allowingReadAccessTo: html.deletingLastPathComponent())
        NSApp.activate(ignoringOtherApps: true)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ s: NSApplication) -> Bool { true }

    // Verhindert, dass eine hineingezogene Datei die Oberfläche ersetzt.
    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(a.request.url?.lastPathComponent == "index.html" ? .allow : .cancel)
    }

    func webView(_ w: WKWebView, didFinish n: WKNavigation!) {
        guard selfTestRoot != nil else { return }
        let js = ProcessInfo.processInfo.environment["NSPIRE_SELFTEST_JS"] ?? "return 'ok'"
        w.callAsyncJavaScript(js, arguments: [:], in: nil, in: .page) { r in
            switch r {
            case .success(let v): print("SELFTEST OK", v)
            case .failure(let e): print("SELFTEST FAIL", e)
            }
            fflush(stdout)
            NSApp.terminate(nil)
        }
    }

    func buildMenu() {
        let main = NSMenu()
        let appItem = NSMenuItem(); main.addItem(appItem)
        let app = NSMenu()
        app.addItem(withTitle: "Über Nspire Datei-Manager", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        app.addItem(.separator())
        app.addItem(withTitle: "Nspire Datei-Manager ausblenden", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        app.addItem(.separator())
        app.addItem(withTitle: "Nspire Datei-Manager beenden", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = app

        let editItem = NSMenuItem(); main.addItem(editItem)
        let edit = NSMenu(title: "Bearbeiten")
        edit.addItem(withTitle: "Ausschneiden", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        edit.addItem(withTitle: "Kopieren", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        edit.addItem(withTitle: "Einsetzen", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        edit.addItem(withTitle: "Alles auswählen", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editItem.submenu = edit

        let winItem = NSMenuItem(); main.addItem(winItem)
        let win = NSMenu(title: "Fenster")
        win.addItem(withTitle: "Im Dock ablegen", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        win.addItem(withTitle: "Schließen", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        winItem.submenu = win
        NSApp.mainMenu = main
        NSApp.windowsMenu = win
    }

    // MARK: - Brücke

    func userContentController(_ uc: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard let body = message.body as? [String: Any], let cmd = body["cmd"] as? String else {
            replyHandler(nil, "Ungültige Anfrage"); return
        }
        do { replyHandler(try handle(cmd, body["args"] as? [String: Any] ?? [:]), nil) }
        catch { replyHandler(nil, error.localizedDescription) }
    }

    func checked(_ p: String) throws -> URL {
        let u = URL(fileURLWithPath: p).standardizedFileURL
        let r = root.standardizedFileURL.path
        guard u.path == r || u.path.hasPrefix(r + "/") else { throw BridgeError("Zugriff ist nur innerhalb des Arbeitsordners erlaubt.") }
        guard fm.fileExists(atPath: u.path) else { throw BridgeError("„\(u.lastPathComponent)“ wurde nicht gefunden.") }
        return u
    }

    func isRoot(_ u: URL) -> Bool { u.standardizedFileURL.path == root.standardizedFileURL.path }

    func validName(_ n: String?) throws -> String {
        let n = (n ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !n.isEmpty, !n.contains("/"), !n.contains(":"), !n.hasPrefix("."), n.utf8.count <= 255 else {
            throw BridgeError("Ungültiger Name. Nicht erlaubt sind „/“, „:“ und ein Punkt am Anfang.")
        }
        return n
    }

    func unique(_ dir: URL, _ name: String) -> URL {
        var u = dir.appendingPathComponent(name)
        if !fm.fileExists(atPath: u.path) { return u }
        let e = (name as NSString).pathExtension, stem = (name as NSString).deletingPathExtension
        var i = 2
        repeat {
            u = dir.appendingPathComponent(e.isEmpty ? "\(stem) (\(i))" : "\(stem) (\(i)).\(e)")
            i += 1
        } while fm.fileExists(atPath: u.path)
        return u
    }

    func entry(_ u: URL) -> [String: Any] {
        let v = try? u.resourceValues(forKeys: [.isDirectoryKey, .isPackageKey, .fileSizeKey, .contentModificationDateKey])
        let isDir = (v?.isDirectory ?? false) && !(v?.isPackage ?? false)
        var d: [String: Any] = ["name": u.lastPathComponent, "path": u.path, "dir": isDir, "size": v?.fileSize ?? 0,
                                "mtime": (v?.contentModificationDate?.timeIntervalSince1970 ?? 0) * 1000, "count": 0, "hasSub": false]
        if isDir, let kids = try? fm.contentsOfDirectory(at: u, includingPropertiesForKeys: [.isDirectoryKey], options: [.skipsHiddenFiles]) {
            d["count"] = kids.count
            d["hasSub"] = kids.contains { (try? $0.resourceValues(forKeys: [.isDirectoryKey]).isDirectory) == true }
        }
        return d
    }

    func transfer(_ paths: [URL], to dest: URL, copy: Bool) throws -> [String] {
        var out: [String] = []
        for src in paths {
            if isRoot(src) { throw BridgeError("Der Arbeitsordner selbst kann nicht verschoben werden.") }
            if dest.path == src.path || dest.path.hasPrefix(src.path + "/") {
                throw BridgeError("„\(src.lastPathComponent)“ kann nicht in sich selbst \(copy ? "kopiert" : "verschoben") werden.")
            }
            if !copy && src.deletingLastPathComponent().standardizedFileURL.path == dest.path { out.append(src.path); continue }
            let target = unique(dest, src.lastPathComponent)
            if copy { try fm.copyItem(at: src, to: target) } else { try fm.moveItem(at: src, to: target) }
            out.append(target.path)
        }
        return out
    }

    func handle(_ cmd: String, _ a: [String: Any]) throws -> Any? {
        func str(_ k: String) throws -> String {
            guard let v = a[k] as? String else { throw BridgeError("Parameter „\(k)“ fehlt.") }
            return v
        }
        func paths() throws -> [URL] {
            guard let v = a["paths"] as? [String], !v.isEmpty else { throw BridgeError("Keine Objekte ausgewählt.") }
            return try v.map { try checked($0) }
        }

        switch cmd {
        case "root":
            return ["path": root.path, "name": root.lastPathComponent]

        case "chooseRoot":
            let p = NSOpenPanel()
            p.canChooseDirectories = true; p.canChooseFiles = false; p.canCreateDirectories = true
            p.prompt = "Auswählen"; p.message = "Arbeitsordner für den Nspire Datei-Manager wählen"
            p.directoryURL = root
            guard p.runModal() == .OK, let u = p.url else { return nil }
            root = u
            return ["path": u.path, "name": u.lastPathComponent]

        case "list":
            let dir = try checked(try str("path"))
            let items = try fm.contentsOfDirectory(at: dir, includingPropertiesForKeys: [.isDirectoryKey, .fileSizeKey, .contentModificationDateKey],
                                                   options: [.skipsHiddenFiles])
            return items.map(entry)

        case "mkdir":
            let parent = try checked(try str("parent"))
            let target = unique(parent, try validName(a["name"] as? String))
            try fm.createDirectory(at: target, withIntermediateDirectories: false)
            return target.path

        case "rename":
            let src = try checked(try str("path"))
            if isRoot(src) { throw BridgeError("Den Arbeitsordner kannst du hier nicht umbenennen.") }
            let name = try validName(a["name"] as? String)
            let target = src.deletingLastPathComponent().appendingPathComponent(name)
            if target.path == src.path { return src.path }
            if fm.fileExists(atPath: target.path) && target.path.lowercased() != src.path.lowercased() {
                throw BridgeError("„\(name)“ existiert hier bereits.")
            }
            try fm.moveItem(at: src, to: target)
            return target.path

        case "move", "copy":
            return try transfer(try paths(), to: try checked(try str("dest")), copy: cmd == "copy")

        case "trash":
            for u in try paths() {
                if isRoot(u) { throw BridgeError("Der Arbeitsordner selbst kann nicht gelöscht werden.") }
                try fm.trashItem(at: u, resultingItemURL: nil)
            }
            return true

        case "open":
            NSWorkspace.shared.open(try checked(try str("path")))
            return true

        case "reveal":
            NSWorkspace.shared.activateFileViewerSelecting([try checked(try str("path"))])
            return true

        case "importPanel":
            let dest = try checked(try str("dest"))
            let p = NSOpenPanel()
            p.canChooseFiles = true; p.canChooseDirectories = true; p.allowsMultipleSelection = true
            p.prompt = "Importieren"; p.message = "Dateien oder Ordner wählen, die nach „\(dest.lastPathComponent)“ kopiert werden"
            guard p.runModal() == .OK else { return [String]() }
            return try p.urls.map { u -> String in
                let t = unique(dest, u.lastPathComponent)
                try fm.copyItem(at: u, to: t)
                return t.path
            }

        case "importData":
            let dest = try checked(try str("dest"))
            let name = try validName(a["name"] as? String)
            guard let b64 = a["data"] as? String, let data = Data(base64Encoded: b64) else { throw BridgeError("Die Datei konnte nicht gelesen werden.") }
            let t = unique(dest, name)
            try data.write(to: t)
            return t.path

        case "exportPanel":
            let srcs = try paths()
            let p = NSOpenPanel()
            p.canChooseFiles = false; p.canChooseDirectories = true; p.canCreateDirectories = true
            p.prompt = "Exportieren"; p.message = "Zielordner für \(srcs.count) Objekt(e) wählen"
            guard p.runModal() == .OK, let d = p.url else { return nil }
            for s in srcs { try fm.copyItem(at: s, to: unique(d, s.lastPathComponent)) }
            return d.path

        default:
            throw BridgeError("Unbekannter Befehl: \(cmd)")
        }
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
