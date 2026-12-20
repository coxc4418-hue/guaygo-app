# Guía de Publicación en Google Play Store — GuayGo (`v1.1.0`)

**Cuenta de Google Play Console:** `mayraworkdrive@gmail.com`  
**Package ID (Application ID):** `com.segnini.guaygo`  
**Versión:** `1.1.0` (`versionCode: 2`) · **Target SDK:** `36` (Android 16) · **Min SDK:** `24` (Android 7.0)  
**Producción Web / Backend:** `https://guaygo-app.web.app` (Firebase `guaygo-app`)

---

## 1. Archivos listos para subir (`dist-playstore/`)

Todos los archivos exactos que pide Google Play Console ya están generados y validados en la carpeta `C:\Users\Usuario\Desktop\GuayGoApp\dist-playstore\`:

| Requisito en Play Console | Archivo exacto | Especificación |
|---|---|---|
| **App Bundle firmado (`.aab`)** | `dist-playstore/GuayGo-v1.1.0-release.aab` | Firmado con `guaygo-release.jks`, targetSdk 36 |
| **Ícono de la app** | `dist-playstore/icon-512x512.png` | `512 × 512 px` PNG |
| **Gráfico de funciones (Feature Graphic)** | `dist-playstore/feature-graphic-1024x500.png` | `1024 × 500 px` PNG |
| **Capturas de teléfono (5 pantallas)** | `dist-playstore/screenshots/01_inicio.png` … `05_perfil.png` | `1080 × 1920 px` (9:16) |

> **Respaldo crítico:** Guarda una copia segura de `android/app/guaygo-release.jks` y `android/keystore.properties` fuera de la PC (Google Drive privado o USB). Google Play exige la misma clave de subida para todas las futuras actualizaciones.

---

## 2. Paso a paso en Google Play Console

### Paso A — Crear la aplicación
1. En **Google Play Console** (`https://play.google.com/console`), haz clic en **Crear app**.
2. Completa:
   - **Nombre de la app:** `GuayGo`
   - **Idioma predeterminado:** `Español (Latinoamérica)` (o `Español (España)`)
   - **App o juego:** `App` (o `Juego` → recomendación: **App**, categoría **Social** o **Entretenimiento**, pasa revisión más rápido y refleja el chat + música + retos).
   - **Gratis o de pago:** `Gratis`
   - Marca las casillas de **Políticas del programa para desarrolladores** y **Leyes de exportación de EE. UU.** → **Crear app**.

---

### Paso B — Ficha de Play Store principal (textos listos para copiar y pegar)
- **Nombre de la app (máx. 30 caracteres):**
  ```
  GuayGo: Retos, Ligas y Música
  ```
- **Descripción breve (máx. 80 caracteres):**
  ```
  Cumple misiones con fotos reales, compite en ligas, chatea y comparte música.
  ```
- **Descripción completa:**
  ```
  ¡Bienvenido a GuayGo! La comunidad donde los retos diarios en el mundo real se convierten en competencia sana con tus amigos.

  ¿Qué puedes hacer en GuayGo?
  • Misiones diarias con fotos reales: Acepta retos creativos, toma tu foto desde la app y compártela con tu liga para que validen tu misión.
  • Ligas y Ranking semanal: Crea tu propia liga privada con amigos o únete con un código de invitación. Suma puntos, mantén tu racha y sube en la tabla de posiciones.
  • GuayGo Música: Descubre, sube y comparte pistas de audio y canciones directamente con tu comunidad mientras navegas por la app.
  • Social, Historias y Chat en vivo: Sigue a otros jugadores, conversa por chat directo, envía fotos y comparte tus mejores momentos.
  • Privacidad y control total: Eliminamos automáticamente los metadatos GPS de tus fotos antes de subirlas, puedes hacer tu perfil privado, bloquear o reportar usuarios y eliminar tu cuenta en cualquier momento desde Ajustes.

  Descarga GuayGo, arma tu liga y empieza a sumar puntos hoy mismo.
  ```
- **Correo electrónico de soporte:** `mayraworkdrive@gmail.com`
- **Sitio web:** `https://guaygo-app.web.app`
- **Categoría:** `Social` · **Etiquetas sugeridas:** `Redes sociales`, `Música y audio`, `Fotografía`
- Sube el **Ícono (`icon-512x512.png`)**, el **Gráfico de funciones (`feature-graphic-1024x500.png`)** y las **5 capturas (`screenshots/01_inicio.png` a `05_perfil.png`)**.

---

### Paso C — Contenido de la app (Políticas obligatorias)

1. **Política de privacidad:**
   - URL: `https://guaygo-app.web.app/privacidad`
2. **Acceso a la app (App Access):**
   - Selecciona: *"Algunas partes o todas están restringidas"* → **Añadir instrucciones**.
   - **Nombre:** `Cuenta de prueba para revisión`
   - **Instrucciones:** *"Puedes pulsar el botón «Probar en modo demo» en la pantalla de inicio para explorar todas las pantallas sin registro, o iniciar sesión con una cuenta de correo de prueba."* (Si prefieres dar un correo+clave fijo de prueba en Firebase Auth, agrégalo aquí).
3. **Anuncios:**
   - `No, mi app no contiene anuncios`.
4. **Clasificación de contenido (IARC):**
   - Correo: `mayraworkdrive@gmail.com`
   - Categoría: `Red social, foros, blogs y contenido generado por usuarios`.
   - Violencia / Contenido sexual / Lenguaje ofensivo / Sustancias / Juegos de azar: `No`.
   - ¿Permite a los usuarios interactuar / compartir contenido (fotos, chat, audio)?: `Sí`.
   - ¿Comparte ubicación física del usuario?: `No` (eliminamos metadatos GPS de las fotos).
   - Resultado esperado: **PEGI 12 / ESRB Teen (+13)** (coincide con nuestra política de privacidad).
5. **Público objetivo y contenido:**
   - Grupos de edad: marca **13-15**, **16-17** y **18 o más** (NO marcar menores de 13 años).
   - ¿Podría atraer involuntariamente a niños?: `No`.
6. **Seguridad de los datos (Data Safety):**
   - ¿Recopila o comparte datos?: `Sí` (recopila, **NO comparte con terceros** ni vende datos).
   - ¿Los datos están cifrados en tránsito?: `Sí` (Firebase HTTPS/TLS).
   - ¿Permite solicitar la eliminación de cuenta?: `Sí` → **URL de eliminación de cuenta:** `https://guaygo-app.web.app/privacidad`
   - **Tipos de datos recopilados** (todos solo para *Funcionalidad de la app* y *Administración de cuentas*, NO para publicidad):
     - **Información personal:** Nombre, Dirección de correo electrónico, IDs de usuario.
     - **Fotos y videos:** Fotos (opcionales, para perfil y misiones).
     - **Audio:** Archivos de música / grabaciones de voz (opcionales, para GuayGo Música).
     - **Mensajes:** Otros mensajes en la app (chat entre amigos).
7. **Apps gubernamentales:** `No`.
8. **Funciones financieras / Salud:** `No`.

---

### Paso D — Subir el App Bundle (`.aab`)
> **Importante (cuentas personales nuevas de Google Play):** Desde noviembre de 2023, las cuentas personales nuevas requieren una **Prueba cerrada (Closed Testing)** con **12 testers activos durante 14 días continuos** antes de habilitar el botón de **Producción**. Si tu cuenta es personal nueva, sube primero el `.aab` en **Pruebas → Prueba cerrada** (crea una lista de correos de 12 amigos/familiares para que acepten el enlace e instalen la app). Si es cuenta de organización, puedes ir directo a **Producción**.

1. Ve a **Pruebas → Prueba cerrada** (o **Producción** si está habilitado) → **Crear nueva versión**.
2. En **Firma de apps de Google Play**, haz clic en **Continuar / Usar clave administrada por Google** (recomendado).
3. Sube el archivo: `dist-playstore/GuayGo-v1.1.0-release.aab`.
4. **Nombre de la versión:** `1.1.0`
5. **Notas de la versión (`<es-419>`):**
   ```
   Lanzamiento inicial de GuayGo v1.1.0: misiones diarias con fotos reales, ligas con amigos, ranking semanal, chat en vivo y GuayGo Música.
   ```
6. Haz clic en **Siguiente → Guardar → Enviar cambios a revisión**.

---

### Paso E — ¡CRÍTICO! Activar Google Sign-In en la versión de Play Store (SHA-1)
Cuando Google Play procese tu `.aab` por primera vez:
1. En Google Play Console ve a **Configuración → Integridad de la app (App Integrity) → Firma de apps de Google Play**.
2. Copia el **Certificado de firma de la app → Huella digital SHA-1** (y también el **SHA-256**).
3. Entra a **Firebase Console** (`https://console.firebase.google.com/project/guaygo-app/settings/general`) → selecciona la app Android `com.segnini.guaygo` → **Añadir huella digital** y pega ese SHA-1 y SHA-256.
4. *(Opcional)* Actualiza también `client/public/.well-known/assetlinks.json` con el SHA-256 de firma de Google Play para que los enlaces `https://guaygo-app.web.app/l/...` y `/musica` abran la app directamente.
