// Renders the app icon (icon.png, icon.icns) and menu bar template icons from SF Symbols.
// Usage: swift scripts/generate-icons.swift assets
import AppKit

let outDir = URL(fileURLWithPath: CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "assets")

func writePNG(_ image: NSBitmapImageRep, _ name: String, in dir: URL = outDir) {
  let data = image.representation(using: .png, properties: [:])!
  try! data.write(to: dir.appendingPathComponent(name))
}

func canvas(_ size: Int, draw: (CGRect) -> Void) -> NSBitmapImageRep {
  let rep = NSBitmapImageRep(
    bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size, bitsPerSample: 8, samplesPerPixel: 4,
    hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
  NSGraphicsContext.saveGraphicsState()
  NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
  draw(CGRect(x: 0, y: 0, width: size, height: size))
  NSGraphicsContext.restoreGraphicsState()
  return rep
}

func symbol(_ name: String, pointSize: CGFloat, color: NSColor, weight: NSFont.Weight = .semibold) -> NSImage {
  let config = NSImage.SymbolConfiguration(pointSize: pointSize, weight: weight)
    .applying(NSImage.SymbolConfiguration(paletteColors: [color]))
  return NSImage(systemSymbolName: name, accessibilityDescription: nil)!.withSymbolConfiguration(config)!
}

func drawCentered(_ image: NSImage, in rect: CGRect) {
  let size = image.size
  image.draw(in: CGRect(x: rect.midX - size.width / 2, y: rect.midY - size.height / 2, width: size.width, height: size.height))
}

func appIcon(_ size: Int) -> NSBitmapImageRep {
  canvas(size) { rect in
    let scale = CGFloat(size) / 1024
    let tile = rect.insetBy(dx: 100 * scale, dy: 100 * scale)
    let path = NSBezierPath(roundedRect: tile, xRadius: 185 * scale, yRadius: 185 * scale)
    NSGradient(
      starting: NSColor(red: 0.42, green: 0.69, blue: 0.88, alpha: 1),
      ending: NSColor(red: 0.16, green: 0.38, blue: 0.66, alpha: 1)
    )!.draw(in: path, angle: -90)
    drawCentered(symbol("checklist", pointSize: 430 * scale, color: .white), in: tile.offsetBy(dx: 8 * scale, dy: 0))
  }
}

func trayIcon(_ size: Int) -> NSBitmapImageRep {
  canvas(size) { rect in
    drawCentered(symbol("checklist", pointSize: CGFloat(size) * 0.78, color: .black, weight: .medium), in: rect)
  }
}

writePNG(appIcon(1024), "icon.png")
writePNG(trayIcon(16), "iconTemplate.png")
writePNG(trayIcon(32), "iconTemplate@2x.png")

let iconset = FileManager.default.temporaryDirectory.appendingPathComponent("icon.iconset")
try? FileManager.default.removeItem(at: iconset)
try! FileManager.default.createDirectory(at: iconset, withIntermediateDirectories: true)
for base in [16, 32, 128, 256, 512] {
  writePNG(appIcon(base), "icon_\(base)x\(base).png", in: iconset)
  writePNG(appIcon(base * 2), "icon_\(base)x\(base)@2x.png", in: iconset)
}
let iconutil = Process()
iconutil.executableURL = URL(fileURLWithPath: "/usr/bin/iconutil")
iconutil.arguments = ["-c", "icns", iconset.path, "-o", outDir.appendingPathComponent("icon.icns").path]
try! iconutil.run()
iconutil.waitUntilExit()
guard iconutil.terminationStatus == 0 else { fatalError("iconutil failed") }
print("Icons written to \(outDir.path)")
