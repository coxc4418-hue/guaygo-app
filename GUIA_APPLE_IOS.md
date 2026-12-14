# Guía de Publicación iOS / App Store Connect — GuayGo (v1.1.0 · Build 2)

Esta guía resume los cambios aplicados para cumplir con la **Revisión de Apple (Guideline 5.1.1 — Purpose Strings)** y los pasos exactos para generar y reenviar el nuevo build en App Store Connect.

## 1. Correcciones aplicadas en `ios/App/App/Info.plist`

- **`NSCameraUsageDescription`:** Actualizada con descripción completa y ejemplo concreto de uso (tomar fotos para completar misiones diarias/especiales en la liga y actualizar la foto de perfil).
- **`NSMicrophoneUsageDescription`:** Agregada con descripción completa y ejemplo concreto de uso (grabar pistas o notas de audio para subirlas a la sección **GuayGo Música**).
- **`NSPhotoLibraryUsageDescription` y `NSPhotoLibraryAddUsageDescription`:** Actualizadas con ejemplos concretos (elegir foto de perfil / compartir fotos en el chat y guardar recuerdos de misiones).
- **`NSLocationWhenInUseUsageDescription`:** **No incluida** (GuayGo no solicita ni utiliza GPS/ubicación, ni contiene frameworks ni plugins de `CoreLocation`, cumpliendo con la indicación de Apple de no declarar permisos sin uso).
- **Versión y Build:** Actualizados a **`1.1.0` (Build `2`)** en `ios/App/App.xcodeproj/project.pbxproj`.

## 2. Cómo compilar y reenviar a Apple en Mac (Xcode 16+)

### Opción A — Usando el repositorio de GitHub
```bash
git clone https://github.com/coxc4418-hue/guaygo-app.git
cd guaygo-app
npm install
npx cap sync ios
open ios/App/App.xcodeproj
```

### Opción B — Sin instalar Node (paquete listo para Xcode)
Descarga `GuayGo-iOS.zip` desde la sección **Releases** de este repositorio, descomprímelo y abre directamente `ios/App/App.xcodeproj` en Xcode.

### Pasos dentro de Xcode
1. Selecciona el proyecto **App** (icono azul a la izquierda) → target **App** → pestaña **Signing & Capabilities**.
2. Marca **Automatically manage signing** y elige tu **Team** de Apple Developer.
3. Confirma en la pestaña **General** que la versión sea **`1.1.0`** y el Build sea **`2`** (o superior al build anterior enviado a App Store Connect).
4. En el menú superior: **Product → Archive**.
5. Al abrirse el **Organizer**, haz clic en **Distribute App → App Store Connect → Upload**.
6. En **App Store Connect**, selecciona el nuevo **Build 2**, guarda y pulsa **Enviar para revisión (Submit for Review)**.
