# API de Cuida Plantas

Node 22 + MariaDB. Guarda casas, plantas, historial y fotos (en disco) y hace de intermediaria con Claude, así que la clave de Claude vive solo en el servidor.

- Acceso: cabecera `X-House-Code` con el código de acceso general (`HOUSE_CODE`). `X-Person` (nombre, codificado en URL) indica quién hace cada anotación.
- Esquema propio: base `cuidaplantas` con tablas `houses`, `plants` y `entries`. Se crean solas al arrancar.
- Variables (`/opt/cuidaplantas/.env`, nunca en el repositorio): `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASS`, `ANTHROPIC_API_KEY`, `HOUSE_CODE`; opcionales `ALLOWED_ORIGIN` (por defecto `https://maetro.github.io`), `CLAUDE_MODEL`.
- Las fotos se sirven en `/photos/<32 hex>.jpg` sin cabecera: el nombre es aleatorio e imposible de adivinar.
- Pruebas: `TEST_DB_PORT=… TEST_DB_USER=… TEST_DB_PASS=… npm test` (necesita una MariaDB con base `cuidaplantas` vacía).
