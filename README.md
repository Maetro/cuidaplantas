# CuidaPlantas

App de Android y de iOS para cuidar las plantas de casa. Haces una foto, preguntas a Claude y la app lleva el historial de cada planta y avisa cuándo regar.

## Qué hace

- **Mis plantas**: cuadrícula con la última foto de cada planta y cuándo toca regar.
- **Hacer foto o preguntar**: Claude mira la foto y responde. Si la planta se parece a una registrada, pregunta «¿es esta?». Si no está en el registro, pregunta si es una planta nueva y la añade (con nombre y frecuencia de riego sugeridos).
- **Historial por planta**: cada foto, pregunta, respuesta y riego queda guardado con su fecha.
- **Avisos de riego**: según la fecha del último riego y la estación (en verano se riega antes, en invierno más tarde). Notificación diaria a las 9:00 si toca regar.
- Diseño de estilo Apple: ver el [diseño de pantallas](https://claude.ai/artifact/Ta7Hw6KthVfTZWmc5ccjJS).

## Instalar en el móvil

1. En GitHub, pestaña **Actions** → último «Android» → descarga el artefacto `CuidaPlantas-debug-apk` y pasa `app-debug.apk` al móvil (hay que permitir «instalar apps desconocidas»).
2. Abre la app → engranaje **Ajustes** → pega la clave de la API de Claude (se crea en console.anthropic.com). Se guarda solo en el móvil.

## Desarrollo

```
./gradlew testDebugUnitTest   # tests
./gradlew assembleDebug       # APK en app/build/outputs/apk/debug/
```

Kotlin, Jetpack Compose, Room, WorkManager y la API de mensajes de Claude (modelo configurable en `ClaudeClient.DEFAULT_MODEL`).

## iOS (iPhone)

Código en `ios/` (SwiftUI, iOS 17+, sin dependencias). Mismas funciones que Android y la misma copia de seguridad (`docs/formato-copia.md`), así que se puede pasar los datos de una a otra.

- El proyecto de Xcode se genera con [XcodeGen](https://github.com/yonaskolb/XcodeGen): `cd ios && xcodegen generate && open CuidaPlantas.xcodeproj` (necesita un Mac con Xcode 15 o superior).
- La acción **iOS** de GitHub ejecuta los tests en un simulador y deja un `.ipa` **sin firmar** como artefacto.
- Instalarla en un iPhone requiere firmarla con un Apple ID (gratis, caduca a los 7 días) o con una cuenta de desarrollador (99 $/año, para TestFlight). Detalles en `docs/ios-instalar.md`.
