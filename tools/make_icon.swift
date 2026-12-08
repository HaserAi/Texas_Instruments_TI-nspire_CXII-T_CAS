// Zeichnet das App-Symbol (1024×1024 PNG). Aufruf: swift make_icon.swift <ausgabe.png>
import Cocoa

let px = 1024
let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px, bitsPerSample: 8, samplesPerPixel: 4,
                           hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
func rgb(_ r: CGFloat, _ g: CGFloat, _ b: CGFloat) -> NSColor { NSColor(deviceRed: r / 255, green: g / 255, blue: b / 255, alpha: 1) }

// Hintergrund
let bg = NSBezierPath(roundedRect: NSRect(x: 100, y: 100, width: 824, height: 824), xRadius: 186, yRadius: 186)
NSGradient(starting: rgb(88, 140, 212), ending: rgb(28, 68, 138))!.draw(in: bg, angle: -90)

// Ordner
let tab = NSBezierPath(roundedRect: NSRect(x: 200, y: 560, width: 250, height: 150), xRadius: 34, yRadius: 34)
rgb(227, 172, 52).setFill(); tab.fill()
let back = NSBezierPath(roundedRect: NSRect(x: 200, y: 300, width: 560, height: 380), xRadius: 40, yRadius: 40)
back.fill()
let front = NSBezierPath(roundedRect: NSRect(x: 200, y: 260, width: 560, height: 340), xRadius: 40, yRadius: 40)
NSGradient(starting: rgb(255, 222, 120), ending: rgb(246, 196, 72))!.draw(in: front, angle: -90)

// Handheld davor
let body = NSBezierPath(roundedRect: NSRect(x: 590, y: 170, width: 260, height: 430), xRadius: 46, yRadius: 46)
NSGraphicsContext.current?.saveGraphicsState()
let sh = NSShadow(); sh.shadowBlurRadius = 30; sh.shadowOffset = NSSize(width: 0, height: -12); sh.shadowColor = NSColor(white: 0, alpha: 0.35); sh.set()
rgb(36, 48, 66).setFill(); body.fill()
NSGraphicsContext.current?.restoreGraphicsState()
let screen = NSBezierPath(roundedRect: NSRect(x: 618, y: 420, width: 204, height: 150), xRadius: 12, yRadius: 12)
NSGradient(starting: rgb(206, 232, 255), ending: rgb(160, 205, 245))!.draw(in: screen, angle: -90)
let graph = NSBezierPath(); graph.lineWidth = 10; graph.lineCapStyle = .round
graph.move(to: NSPoint(x: 638, y: 440)); graph.curve(to: NSPoint(x: 800, y: 550), controlPoint1: NSPoint(x: 700, y: 440), controlPoint2: NSPoint(x: 730, y: 560))
rgb(42, 93, 159).setStroke(); graph.stroke()
rgb(150, 170, 196).setFill()
for row in 0..<3 { for col in 0..<3 {
    NSBezierPath(ovalIn: NSRect(x: 636 + col * 60, y: 210 + row * 58, width: 36, height: 36)).fill()
} }

NSGraphicsContext.restoreGraphicsState()
try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: CommandLine.arguments[1]))
