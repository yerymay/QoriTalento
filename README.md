# Qori Talento — MVP

MVP académico de reclutamiento organizado en ocho módulos (M01–M08). El proyecto separa el frontend y el backend en dos aplicaciones npm independientes:

- **Backend:** Node.js + Express 5 + TypeScript (ESM), con arquitectura de cuatro capas por módulo.
- **Frontend:** Astro 5 + TypeScript + Tailwind CSS v4 + Flowbite.
- **Base de datos:** MySQL 8.0+ o MariaDB 10.6+ (InnoDB).
- **API:** REST JSON bajo `/api/v1`, documentada con OpenAPI/Swagger.

> **Estado actual:** el repositorio incluye la infraestructura base y el módulo `system` (comprobación de conexión). Los módulos funcionales M01–M08 están planificados y aún no implementados. Las rutas de `docs-mvp/API-PREVISTA.md` son un contrato planeado, no endpoints disponibles.

## Requisitos previos

- **Node.js >= 20.19.0** y npm. Verifica con `node -v` y `npm -v`.
- **MySQL 8.0+ o MariaDB 10.6+** en ejecución.
- Un cliente MySQL (`mysql`) disponible en la terminal.
- Git (opcional, solo si vas a clonar el repositorio).

No existe un `package.json` en la raíz ni workspaces: las dependencias se instalan por separado dentro de `Backend/` y `Frontend/`.

## Estructura del proyecto

```text
QoriTalento_MVP/
├── Backend/                  # API Express + TypeScript
│   ├── src/
│   │   ├── config/           # variables de entorno
│   │   ├── modules/system/   # ejemplo de las cuatro capas
│   │   ├── shared/           # conexión MySQL y utilidades
│   │   ├── app.ts            # montaje de rutas y Swagger
│   │   └── server.ts         # punto de composición e inyección
│   ├── tests/                # pruebas Vitest + Supertest
│   ├── openapi-implemented.yaml
│   └── package.json
├── Frontend/                 # Astro + Tailwind + Flowbite
│   ├── src/
│   │   ├── layouts/
│   │   ├── modules/
│   │   ├── pages/
│   │   └── styles/
│   └── package.json
├── database/                 # esquema completo y cargas de demostración
│   ├── 01_schema_unified.sql # estructura completa (27 tablas)
│   ├── 02_seed_1000.sql      # 1000 registros ficticios entre tablas
│   └── 03_seed_resultados_1000_postulantes.sql # carga adicional para resultados
├── contratos/                # OpenAPI planeado
├── docs-mvp/                 # requerimientos, reglas, arquitectura y progreso
└── AGENTS.md                 # guía para agentes de IA
```

## 1. Preparar la base de datos

Para una instalación nueva se usan dos scripts, en este orden: `database/01_schema_unified.sql` crea `qori_talento` con sus **27 tablas**, índices y relaciones; `database/02_seed_1000.sql` añade **1000 registros ficticios** para demostración.

El esquema usa `CREATE TABLE IF NOT EXISTS` y conserva los datos existentes, pero **no actualiza tablas antiguas**. Las migraciones históricas se retiraron de la carpeta para evitar confundirlas con la instalación completa; permanecen en el historial de Git. Una base de una versión anterior necesita una migración específica y revisión de su estructura antes de usar el backend actualizado.

### 1.1 Aplicar el esquema

Desde la raíz del proyecto:

```bash
mysql -u root -p < database/01_schema_unified.sql
```

> **PowerShell:** `cmd /c "mysql -u root -p < database\01_schema_unified.sql"`.
> Si tu cliente no acepta la redirección, entra con `mysql -u root -p` y ejecuta `SOURCE C:/ruta/a/QoriTalento_MVP/database/01_schema_unified.sql;`.

Después, para cargar los datos ficticios de desarrollo:

```bash
mysql -u root -p < database/02_seed_1000.sql
```

> **PowerShell:** `cmd /c "mysql -u root -p < database\02_seed_1000.sql"`.
> En el cliente MySQL: `SOURCE C:/ruta/a/QoriTalento_MVP/database/02_seed_1000.sql;`.

En HeidiSQL, abre el archivo completo `02_seed_1000.sql` en una pestaña nueva de consulta y ejecútalo con F9. Incluye `DELIMITER ^^` para separar correctamente el procedimiento; no ejecutes solo una selección ni lo pegues en el editor de procedimientos.

El seed requiere permisos de creación/ejecución/eliminación de su procedimiento, además de DML; usar la cuenta de instalación. La cuenta de aplicación conserva permisos mínimos. La carga es transaccional y su marca de auditoría impide duplicar el lote si se repite. Los 1000 registros se distribuyen entre tablas; incluyen **24 usuarios**, no 1000 usuarios. Los correos son ficticios bajo `@demo.qoritalento.test`.

#### Credenciales de prueba

Disponibles después de ejecutar `02_seed_1000.sql`. El script adicional `03_seed_resultados_1000_postulantes.sql` reutiliza estas cuentas y conserva sus contraseñas.

- **Reclutador — María Paredes:** correo `reclutador1@demo.qoritalento.test`, contraseña `QoriDemo2026!`.
- **Postulante — Valeria Paredes:** correo `postulante01@demo.qoritalento.test`, contraseña `QoriDemo2026!`.

No hay una cuenta administradora implementada. También existen `reclutador2` a `reclutador4` y `postulante02` a `postulante20`, todos bajo `@demo.qoritalento.test` y con la misma contraseña. Las 999 cuentas adicionales del script `03` también usan `QoriDemo2026!`. Los usuarios anteriores a estas cargas conservan sus propias credenciales.

### 1.2 Crear el usuario de la aplicación

Copia y ejecuta en el cliente MySQL, cambiando `TU_PASSWORD_LOCAL` por tu contraseña:

```sql
CREATE USER IF NOT EXISTS 'qori_app'@'localhost' IDENTIFIED BY 'TU_PASSWORD_LOCAL';
GRANT SELECT, INSERT, UPDATE, DELETE ON qori_talento.* TO 'qori_app'@'localhost';
FLUSH PRIVILEGES;
```

> Usa el host correcto (`localhost` o `127.0.0.1`) según tu servidor. No uses `%` sin revisar el acceso.

### 1.3 Comprobar (opcional)

```bash
mysql -u root -p -e "SELECT COUNT(*) AS tablas FROM information_schema.tables WHERE table_schema='qori_talento' AND table_type='BASE TABLE';"
```

Debe devolver **27** en una instalación nueva. El script no migra ni altera tablas existentes: cualquier cambio de esquema requiere un script aparte.


### 1.4 DNI en el perfil

El perfil requiere la columna opcional `users.dni`. Antes de iniciar el backend, selecciona la base configurada en `Backend/.env` y comprueba si ya existe:

```sql
SHOW COLUMNS FROM users LIKE 'dni';
```

El esquema completo ya incluye `users.dni CHAR(8) NULL`. Si no aparece, la base corresponde a una versión anterior: revisar su estructura y preparar la migración necesaria, o recuperar la migración histórica desde Git. Volver a ejecutar el esquema completo no añade columnas a una tabla existente. No se requiere conceder `ALTER` al usuario de la aplicación. El DNI se guarda como texto para conservar ceros iniciales y su formato no verifica la identidad de la persona.

### 1.5 Carga adicional: 1000 postulantes en Resultados y comparación

Después de cargar `02_seed_1000.sql`, puedes ejecutar **opcionalmente** `database/03_seed_resultados_1000_postulantes.sql` completo. En HeidiSQL, ábrelo en una pestaña nueva de consulta y pulsa F9. Usa la misma cuenta de instalación con permisos para procedimientos.

Esta carga agrega **999 usuarios nuevos** y reutiliza `postulante01@demo.qoritalento.test`: la oferta principal **Desarrollador/a Frontend** tendrá 1000 personas distintas, 200 por estado (`PENDING`, `IN_REVIEW`, `SHORTLISTED`, `ADVANCES`, `NOT_ADVANCES`). Agrega otras cuatro ofertas con una postulación de esa misma cuenta para mostrar los cinco estados. Son **1004 postulaciones nuevas**, además de sus documentos, perfiles, pruebas, revisiones y eventos; no equivale al lote de 1000 filas del script anterior.

Los nombres y textos profesionales no incluyen sufijos de demostración. Se normalizan únicamente los nombres originales de las dos cuentas principales del seed base, si aún conservan esos valores; no se cambian sus contraseñas. Los datos siguen siendo sintéticos y quedan identificados en el archivo y en auditoría. Los correos adicionales usan el dominio reservado `@correo.qoritalento.test`. No se ejecuta IA, no se generan rankings ni se decide automáticamente por puntaje. La carga es transaccional y repetirla conserva los cambios realizados desde la aplicación.

Para recorrer el flujo, usa dos sesiones de navegador independientes:

1. Como **reclutador**, entra con `reclutador1@demo.qoritalento.test` y contraseña `QoriDemo2026!`. En **Resultados y comparación**, selecciona **Desarrollador/a Frontend**. Revisa las 50 páginas, filtra estados y busca **Valeria Paredes**. Su postulación principal empieza en revisión y conserva disponibles los siguientes pasos.
2. Como **postulante**, entra con `postulante01@demo.qoritalento.test` y la misma contraseña. En **Mis postulaciones** verás los cinco casos nuevos. En **Diseñador/a de Interfaces**, abre el CV para revisar y confirmar el perfil pendiente. En **Mis exámenes**, inicia y envía la prueba de **Desarrollador/a Frontend**.
3. Vuelve al reclutador, abre la evaluación de Valeria, revisa los tres requisitos con evidencia y guarda la revisión. Consulta sus resultados y registra **Preseleccionado**; recarga el seguimiento del postulante para ver el cambio. Después puedes registrar **Avanza** o **No avanza**. La decisión final no admite reversión.

## 2. Configurar y ejecutar el backend

```powershell
cd Backend
Copy-Item .env.example .env
```

En Bash/macOS/Linux:

```bash
cd Backend
cp .env.example .env
```

Edita `Backend/.env` y coloca la contraseña real de `qori_app`:

```dotenv
NODE_ENV=development
PORT=3001
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=qori_app
DB_PASSWORD=TU_PASSWORD_LOCAL
DB_NAME=qori_talento
```

Instala dependencias y arranca:

```powershell
npm install
npm run dev
```

El backend queda disponible en `http://127.0.0.1:3001`.

### Endpoints de comprobación

| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/health` | Estado de la API; funciona aunque MySQL esté caído. |
| `GET` | `/api/v1/system/health` | Estado de la API bajo el prefijo versionado. |
| `GET` | `/api/v1/system/db-check` | Ejecuta `SELECT 1` contra MySQL. **Solo en desarrollo** (`NODE_ENV !== production`). |
| `GET` | `/api-docs/` | Swagger con los endpoints realmente implementados. |

`/api/v1/system/db-check` responde `503` con un error estructurado si MySQL no está disponible; nunca expone credenciales ni detalles internos.

> Ejecuta siempre el backend desde la carpeta `Backend/`: Swagger resuelve `openapi-implemented.yaml` usando `process.cwd()`.

### Variables de entorno

| Variable | Valor por defecto | Descripción |
|---|---|---|
| `NODE_ENV` | `development` | En `production` no se monta `db-check`. |
| `PORT` | `3001` | Puerto HTTP del backend. |
| `DB_HOST` | `127.0.0.1` | Host de MySQL/MariaDB. |
| `DB_PORT` | `3306` | Puerto de MySQL/MariaDB. |
| `DB_USER` | `qori_app` | Usuario de aplicación. |
| `DB_PASSWORD` | *(vacío)* | Contraseña local; nunca se versiona. |
| `DB_NAME` | `qori_talento` | Nombre de la base de datos. |

## 3. Configurar y ejecutar el frontend

En otra terminal:

```powershell
cd Frontend
npm install
npm run dev
```

Abre `http://127.0.0.1:4321/`. La página comprueba la API y la conexión a la base de datos.

El proxy `/api` hacia `http://127.0.0.1:3001` está configurado **solo para desarrollo** en `Frontend/astro.config.mjs`. En despliegue deberás configurar un reverse proxy o una URL de API con CORS y sesiones seguras.

## 4. Verificación y pruebas

### Backend

```powershell
cd Backend
npm run check   # tsc --noEmit
npm test        # Vitest + Supertest (no requiere MySQL)
npm run build   # compila a dist/
```

- Un archivo de prueba: `npx vitest run tests/system.test.ts`
- Un caso concreto: `npx vitest run -t "texto del caso"`
- Orden recomendado: `npm run check` -> `npm test` -> `npm run build`.
- `npm run check` **no** typechequea la carpeta `tests/` (excluida en `tsconfig.json`).
- Para ejecutar la versión compilada: `npm start` (desde `Backend/`).

### Frontend

```powershell
cd Frontend
npm run check   # astro check
npm run build   # genera dist/
npm run preview # sirve la build localmente
```

No hay linter ni pruebas automatizadas de frontend configuradas.

## Solución de problemas

- **`db-check` devuelve `503`:** confirma que MySQL está en ejecución, que `DB_PASSWORD` es correcta y que el usuario existe para el host usado. Prueba `mysql -u qori_app -p -h 127.0.0.1`.
- **`EADDRINUSE` en el puerto 3001 o 4321:** cierra el proceso que lo ocupa o cambia `PORT` en `Backend/.env`. Si cambias el puerto del backend, actualiza también el proxy en `Frontend/astro.config.mjs`.
- **Swagger da error o no encuentra el YAML:** inicia el backend desde `Backend/`, no desde la raíz del repositorio.
- **PowerShell rechaza `<`:** usa `cmd /c "mysql -u root -p < database\01_schema_unified.sql"` o el comando `SOURCE` dentro del cliente MySQL.
- **`npm install` falla en la raíz:** no hay `package.json` raíz. Ejecuta la instalación dentro de `Backend/` o `Frontend/`.
- **El frontend muestra la API como “No disponible”:** verifica que el backend esté corriendo en `127.0.0.1:3001`. El proxy solo aplica en desarrollo.
- **Versión de Node incorrecta:** actualiza a Node >= 20.19.0; `package.json` declara esa versión mínima.
