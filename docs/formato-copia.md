# Formato de copia de seguridad (Android e iOS)

Archivo `.zip` (`cuidaplantas-AAAA-MM-DD.zip`) con:

- `data.json` (UTF-8)
- `photos/<archivo>.jpg` (fotos; los nombres solo deben ser únicos)

La **clave de la API de Claude nunca se incluye**.

```json
{
  "version": 1,
  "exportedAt": 1766880000000,
  "plants": [
    { "id": 1, "name": "Monstera del salón", "species": "Monstera deliciosa",
      "intervalDays": 8, "createdAt": 1766000000000 }
  ],
  "entries": [
    { "id": 1, "plantId": 1, "type": "FOTO", "date": 1766500000000,
      "photo": "photos/abc.jpg", "question": "¿Por qué tiene hojas marrones?", "answer": "Falta humedad." }
  ]
}
```

- Fechas: milisegundos desde 1970 (UTC). `id` y `plantId` son números enteros.
- `type`: `FOTO`, `PREGUNTA`, `RIEGO` o `NOTA`.
- `intervalDays`: días entre riegos en primavera/otoño (1–60). La estación lo ajusta (verano ×0,7, invierno ×1,5).
- `photo`, `question` y `answer` pueden ser `null`.
- Importar **sustituye** todos los datos del dispositivo. Si `version` es mayor que la que entiende la app, se rechaza.
