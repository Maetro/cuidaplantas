# Instalar la app en un iPhone

Apple solo deja instalar apps firmadas. Opciones, de más sencilla a más cómoda:

1. **Con un Mac (gratis)**: instala Xcode, `brew install xcodegen`, `cd ios && xcodegen generate`, abre `CuidaPlantas.xcodeproj`, en *Signing & Capabilities* elige tu Apple ID como equipo y pulsa Ejecutar con el iPhone conectado. La app caduca a los 7 días y hay que reinstalarla.
2. **Sin Mac, desde Windows (gratis)**: descarga el `.ipa` sin firmar del artefacto de la acción *iOS* y fírmalo con [Sideloadly](https://sideloadly.io) o AltStore usando tu Apple ID. También caduca a los 7 días (AltStore la renueva solo si el PC está encendido).
3. **Cuenta de desarrollador de Apple (99 $/año)**: permite TestFlight, y la app instalada dura 90 días por versión y se actualiza desde el iPhone. Para que la acción de GitHub la suba hay que añadir el certificado y la clave de la App Store Connect como secretos (aún no está configurado).

Después, en Ajustes de la app se pega la clave de la API de Claude (se guarda en el llavero del iPhone).
