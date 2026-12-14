// Builds a self-contained Xcode project (ios/ + the Capacitor plugins it references)
// so it opens on any Mac without running npm. Usage: npm run cap:sync && node scripts/package-ios.mjs
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const root = process.cwd();
const out = path.join(root, "dist-ios", "GuayGo-iOS");
fs.rmSync(path.join(root, "dist-ios"), { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

const skip = (p) => /[\\/](build|DerivedData|xcuserdata|\.build|android)([\\/]|$)/.test(p);
fs.cpSync(path.join(root, "ios"), path.join(out, "ios"), { recursive: true, filter: (src) => !skip(src) });

const pkg = fs.readFileSync(path.join(root, "ios/App/CapApp-SPM/Package.swift"), "utf8");
const deps = [...pkg.matchAll(/path: "\.\.\/\.\.\/\.\.\/node_modules\/([^"]+)"/g)].map((m) => m[1]);
for (const dep of deps) {
  fs.cpSync(path.join(root, "node_modules", dep), path.join(out, "node_modules", dep), {
    recursive: true,
    filter: (src) => !skip(src) && !src.includes(`${path.sep}node_modules${path.sep}${dep.replace("/", path.sep)}${path.sep}node_modules`),
  });
}

fs.writeFileSync(path.join(out, "LEEME.txt"), `GuayGo — proyecto iOS listo para Xcode

1. Abre ios/App/App.xcodeproj con Xcode 16 o superior (Xcode descarga solo los paquetes Swift).
2. Selecciona el target "App" > Signing & Capabilities > elige tu Team (Apple Developer).
   Bundle ID: com.guaygo.app (puedes cambiarlo si ya usas otro).
3. Ya vienen activados: Push Notifications, Sign in with Apple y Associated Domains
   (cambia "applinks:app.tudominio.com" por el dominio real del servidor).
4. Prueba en un iPhone con ▶︎. Para publicar: Product > Archive > Distribute App > App Store Connect.

La app se conecta al servidor configurado al compilar la web (VITE_API_URL).
Si cambia el dominio hay que regenerar este paquete desde el proyecto (npm run cap:sync && node scripts/package-ios.mjs).
`);

const zip = path.join(root, "dist-ios", "GuayGo-iOS.zip");
if (process.platform === "win32") {
  execSync(`powershell -NoProfile -Command "Compress-Archive -Path '${out}\\*' -DestinationPath '${zip}' -Force"`, { stdio: "inherit" });
} else {
  execSync(`cd "${path.dirname(out)}" && zip -qr "${zip}" GuayGo-iOS`, { stdio: "inherit" });
}
console.log(`Paquete iOS: ${zip} (${(fs.statSync(zip).size / 1e6).toFixed(1)} MB) · plugins: ${deps.length}`);
