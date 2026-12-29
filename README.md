# cuidaplantas
Aplicacion para ayudar con el cuidado de las plantas del hogar

## Webapp (PWA)

La app web está en `docs/` (HTML + JavaScript sin dependencias ni paso de compilación). Se publica con GitHub Pages (rama, carpeta `/docs`) y se instala desde el navegador: Safari → Compartir → "Añadir a pantalla de inicio" en iPhone, Chrome → "Instalar app" en Android.

- Datos y fotos: solo en el navegador del móvil (IndexedDB). Copia exportable `.zip`, mismo formato que las apps nativas.
- Clave de la API de Claude: la pega el usuario en Ajustes; nunca está en el código.
- Probar en local: `cd docs && python3 -m http.server 8000`.
