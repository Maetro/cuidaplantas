# API de Cuida Plantas

Node 22 + MariaDB. Guarda casas, plantas, historial y fotos (en disco) y hace de intermediaria con Claude, así que la clave de Claude vive solo en el servidor.

- Casas: al arrancar se crean las de `SEED_HOUSES` (por defecto `Mallorca,Coruña,Madrid`) si faltan. La app deja elegir entre ellas y recuerda la elección.
- Acceso: por defecto exige la cabecera `X-House-Code` (`HOUSE_CODE`). Con `REQUIRE_CODE=false` la API queda abierta (uso familiar) y la app no pide nada; para volver a exigirlo basta quitar esa línea y reiniciar: la app pide el código sola al recibir un 401. `X-Person` (nombre de quien hace la anotación, codificado en URL; la app lo pide una vez por móvil) indica quién hace cada anotación.
- Tope diario de consultas a Claude: `DAILY_ANALYZE_LIMIT` (por defecto 150 al día en total) para acotar el gasto si alguien abusa de una API abierta.
- Esquema propio: base `cuidaplantas` con tablas `houses`, `plants`, `entries` y `usage_daily`. Se crean solas al arrancar.
- Variables (`/opt/cuidaplantas/.env`, nunca en el repositorio): `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASS`, `ANTHROPIC_API_KEY`, `HOUSE_CODE`; opcionales `REQUIRE_CODE`, `SEED_HOUSES`, `DAILY_ANALYZE_LIMIT`, `ALLOWED_ORIGIN` (por defecto `https://maetro.github.io`), `CLAUDE_MODEL`.
- Las fotos se sirven en `/photos/<32 hex>.jpg` sin cabecera: el nombre es aleatorio e imposible de adivinar.
- Pruebas: `TEST_DB_PORT=… TEST_DB_USER=… TEST_DB_PASS=… npm test` (necesita una MariaDB con base `cuidaplantas` vacía).
