# GuayGo

App social de misiones con fotos. La gente entra en **ligas** (de hasta 10 personas, o en eventos sin límite) y recibe **misiones diarias**. Sube la foto, **la liga la valida** votando como en las historias de Instagram, y así suma puntos para el **ranking semanal**. Hay misiones especiales para encontrarse en persona, amigos, chat directo y grupal, y un panel de administración.

**En producción:** https://guaygo-app.web.app — el mismo código sirve para la web, Android e iOS.

| Parte | Tecnología |
|---|---|
| App (web y móvil) | React 19 + Vite + Tailwind 4, empaquetada con **Capacitor 8** para Android e iOS |
| Inicio de sesión | **Firebase Authentication**: correo y contraseña, Google (web, Android e iOS) y Apple (iPhone) |
| Datos y tiempo real | **Cloud Firestore**. Los listeners actualizan la app al instante |
| Backend | **No hay servidor.** La lógica del juego (votos, puntos, ligas, permisos) está en `firestore.rules` |
| Web | **Firebase Hosting** |
| Fotos | Se comprimen en el teléfono (sin GPS) y se guardan dentro de Firestore |

Todo funciona en el **plan gratuito Spark** de Firebase, sin tarjeta.

## Un clic: `GuayGo.bat`

Haz doble clic en `GuayGo.bat` y tendrás un menú para:

- abrir la web;
- publicar cambios;
- generar el APK;
- generar el paquete de Xcode;
- crear o borrar la liga demo;
- probar en local.

## Comandos

```bash
npm install
npm run dev            # app en http://localhost:5173, conectada a Firebase real
npm run deploy         # compila y publica la web + reglas + índices
npm run android:apk    # APK firmado → android/app/build/outputs/apk/release/
npm run ios:package    # dist-ios/GuayGo-iOS.zip para Xcode
npm run emulators      # emuladores locales de Auth + Firestore
npm run test:rules     # 56 pruebas de seguridad contra los emuladores
node scripts/seed-demo.mjs [--delete]          # liga demo con jugadores y fotos
node scripts/seed-config.mjs correo@admin.com  # banco de misiones, canción y administradores
```

## Cuentas

- **Administradores:** `andreamillar2021@gmail.com` y `coxc4418@gmail.com`. Deben entrar **con Google** (el correo tiene que estar verificado). Para agregar más, ejecuta `node scripts/seed-config.mjs otro@gmail.com`.
- **Demo:** del `demo.maria@guaygo.app` al `demo.carla@guaygo.app`, todas con la contraseña `guaygo123`. Están en la liga pública "Liga Demo GuayGo" (código `DEMORX`).

## Android

- La firma está en `android/app/guaygo-release.jks` + `android/keystore.properties`. **Respáldalos.** Sin esos archivos no se pueden publicar actualizaciones con la misma firma.
- Las huellas SHA-1 y SHA-256 ya están registradas en Firebase, así que el login con Google funciona en el APK.
- Para Play Store, genera el AAB con `cd android && gradlew bundleRelease`. Si usas "Firma de apps de Google Play", agrega en Firebase (Configuración › App Android) la huella SHA-1 que te muestra Play Console.

## iOS (lo termina quien tenga Mac)

Se entrega `dist-ios/GuayGo-iOS.zip`. Trae el proyecto de Xcode con sus plugins, íconos, splash y estas capacidades ya configuradas:

- permisos de cámara y fotos;
- Sign in with Apple;
- URL scheme de Google;
- Associated Domains.

En la Mac:

1. Abre `ios/App/App.xcodeproj`.
2. En Signing & Capabilities, elige el Team.
3. Ejecuta Product › Archive.

El bundle ID es `com.guaygo.app` y la app iOS ya está registrada en Firebase. Para que Apple funcione, en el portal de Apple el App ID debe tener activado "Sign in with Apple".

## Reglas del juego

- Un usuario está en una liga a la vez. Hay ligas por días (de 1 a 7) y **express** (de 5 a 60 minutos, se validan con 1 voto).
- Cada día la liga recibe 40 misiones sacadas del banco, que se edita en Admin. El día de juego usa la hora de República Dominicana (UTC-4).
- Las misiones diarias son **exclusivas**: se la lleva la primera persona cuya foto se valida. Si la rechazan, la misión vuelve a quedar libre.
- Una foto se valida con **2 votos** (1 si la liga tiene 2 personas o es express). Nadie puede votar su propia foto ni votar dos veces.
- Hay **misiones especiales**: las crea el admin de la liga, o el administrador general para todas las ligas. Todos pueden completarlas.
- Hay **eventos**: ligas destacadas sin límite de personas, con logo y color propio.
- Puntos:
  - Puntos totales: definen el nivel y el ranking global.
  - Puntos de temporada: definen el ranking semanal. Al renovar la temporada vuelven a 0.
  - Amistad nueva: +10 puntos, una sola vez por pareja.
- Moderación: reportar, bloquear, suspender, borrar contenido y eliminar la cuenta desde la app.

## Límites del plan gratuito y cómo crecer

| Límite diario de Spark | Equivale a |
|---|---|
| 50 000 lecturas / 20 000 escrituras | cientos de jugadores activos al día |
| 1 GB de base de datos | unas 4 000 fotos |
| 10 GB de transferencia de Hosting al mes | de sobra para la web |

**Para crecer, pasa al plan Blaze** (pago por uso; incluye las mismas cuotas gratis). Con Blaze se puede:

- mover las fotos a Cloud Storage;
- agregar notificaciones push con Cloud Functions (FCM para Android y APNs para iOS);
- programar tareas, como cerrar temporadas automáticamente.

## Estructura

```
client/src/lib/      firebase.ts (conexión), live.ts (datos en vivo), selectors.ts, actions.ts (escrituras), hooks.ts
client/src/pages/    pantallas
firestore.rules      seguridad y lógica del juego (¡léelo antes de cambiar actions.ts!)
shared/              reglas del juego y banco de misiones
android/ ios/        proyectos nativos
scripts/             pruebas, demo, configuración, empaquetado iOS, íconos
docs/capturas/       capturas en iPhone, Android, iPad y computadora
```
